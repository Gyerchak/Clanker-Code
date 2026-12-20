using System.Collections;
using System.Collections.Concurrent;
using System.Reflection;
using System.Runtime.Loader;
using System.Text;

try {
    Render(args[0], args[1], args[2]);
    return 0;
} catch (Exception error) {
    Console.Error.WriteLine(error.GetBaseException().Message);
    return 1;
}

// OpenUtau's desktop core drives phonemization from its main thread.
static void Render(string libraries, string input, string output) {
    Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
    AssemblyLoadContext.Default.Resolving += (context, name) => {
        var path = Path.Combine(libraries, name.Name + ".dll");
        return File.Exists(path) ? context.LoadFromAssemblyPath(path) : null;
    };
    var core = AssemblyLoadContext.Default.LoadFromAssemblyPath(Path.Combine(libraries, "OpenUtau.Core.dll"));
    Type Type(string name) => core.GetType("OpenUtau." + name, throwOnError: true)!;
    object Singleton(Type type) => type.BaseType!.GetProperty("Inst")!.GetValue(null)!;
    var docType = Type("Core.DocManager");
    var doc = Singleton(docType);
    using var queue = new BlockingCollection<Action>();
    docType.GetProperty("PostOnUIThread")!.SetValue(doc, (Action<Action>)queue.Add);
    docType.GetProperty("RequestFrame")!.SetValue(doc, (Action<Action>)queue.Add);
    docType.GetMethod("Initialize")!.Invoke(doc, [Thread.CurrentThread, TaskScheduler.Default]);
    var singerManager = Type("Core.SingerManager");
    singerManager.GetMethod("SearchAllSingers")!.Invoke(Singleton(singerManager), null);
    var toolsManager = Type("Classic.ToolsManager");
    toolsManager.GetMethod("Initialize")!.Invoke(Singleton(toolsManager), null);

    var project = Type("Core.Format.Ustx").GetMethod("Load")!.Invoke(null, [input])!;
    var projectType = project.GetType();
    var parts = (IList)projectType.GetField("parts")!.GetValue(project)!;
    var tracks = (IList)projectType.GetField("tracks")!.GetValue(project)!;
    var voicePartType = Type("Core.Ustx.UVoicePart");
    var voiceParts = parts.Cast<object>().Where(voicePartType.IsInstanceOfType).ToArray();
    if (voiceParts.Length == 0) throw new InvalidOperationException("The USTX has no vocal parts.");
    var load = Activator.CreateInstance(Type("Core.LoadProjectNotification"), project);
    docType.GetMethod("ExecuteCmd")!.Invoke(doc, [load]);
    docType.GetMethod("FlushValidation")!.Invoke(doc, null);

    var upToDate = voicePartType.GetProperty("PhonemesUpToDate")!;
    var deadline = DateTime.UtcNow.AddSeconds(90);
    while (voiceParts.Any(part => !(bool)upToDate.GetValue(part)!)) {
        if (DateTime.UtcNow >= deadline) throw new TimeoutException("OpenUtau phonemization timed out.");
        if (queue.TryTake(out var callback, 100)) callback();
    }

    var buildPhrases = Type("Core.Render.RenderPhrase").GetMethod("FromPart")!;
    var phraseField = voicePartType.GetField("renderPhrases")!;
    foreach (var part in voiceParts) {
        var trackNumber = (int)voicePartType.GetField("trackNo")!.GetValue(part)!;
        var track = tracks[trackNumber]!;
        var singer = track.GetType().GetProperty("Singer")!.GetValue(track);
        if (singer is null || singer.GetType().GetProperty("Found")!.GetValue(singer) is not true)
            throw new InvalidOperationException($"Track {trackNumber + 1} needs an installed singer.");
        var phones = (IEnumerable)voicePartType.GetField("phonemes")!.GetValue(part)!;
        var errors = phones.Cast<object>().Where(phone => phone.GetType().GetProperty("Error")!.GetValue(phone) is true)
            .Select(phone => phone.GetType().GetProperty("phoneme")!.GetValue(phone)).Distinct().Take(10).ToArray();
        if (errors.Length > 0) throw new InvalidOperationException($"Track {trackNumber + 1} has unresolved phonemes: {string.Join(", ", errors)}");
        phraseField.SetValue(part, buildPhrases.Invoke(null, [project, track, part]));
    }
    var playback = Type("Core.PlaybackManager");
    var rendering = (Task)playback.GetMethod("RenderMixdown")!.Invoke(Singleton(playback), [project, output])!;
    while (!rendering.IsCompleted) if (queue.TryTake(out var callback, 100)) callback();
    rendering.GetAwaiter().GetResult();
    if (!File.Exists(output) || new FileInfo(output).Length < 100)
        throw new InvalidOperationException("OpenUtau produced an empty mix. Check note overlap, aliases, and track mute settings.");
}
