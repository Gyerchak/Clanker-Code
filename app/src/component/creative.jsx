import { productionChoice } from "./production"
import { antiControl } from "../context/anti-slop"
import { briefControl, creatorSwitches } from "../context/controls"
import { active } from "../context/tabs"
import { setupOption } from "../context/setup-tools"
import { openToolSetup } from "./tool-setup"
import { Show } from "solid-js"
import { creatorState, creativeOptions, defaults, videoQuality, toggleVideo } from "../../tools/studio/creative.mjs"
import { PlanRow } from "./control-row"
import { reaControl } from "./rea"
import { allowedSources } from "../../tools/studio/generation-policy.mjs"
import { reaAnimationControl } from "./rea-animation"
import { dialog, DialogSelect } from "../ui/dialog"
import { theme } from "../context/theme"
import { runCommand } from "../context/keymap"

const labels = {
  fidelity:["Style fidelity","Direction","How closely the visual language follows the reference"],
  renderer:["Production method","Direction","Match medium chooses the appropriate method for each shot"],
  finish:["Finishing route","Direction","Prefer a proven local workflow for the selected style"],
  cast:["Subject construction","Performance","Test a model sheet, articulated rig or source footage"],
  animation:["Motion","Performance","Weight shifts, held exposures or captured performance"],
  camera:["Camera","Performance","Use the shot to reveal a change in intent or scale"],
  depth:["Space","Performance","Choose perspective and staging appropriate to the style"],
  edit:["Cutting","Performance","What motivates an edit"],
  audio:["Audio","Delivery","No filler sounds. Preserve only approved sources or stems"],
  resolution:["Master size","Delivery","Target dimensions before encoding"],
  fps:["Frame rate","Delivery","Frames per second of the master"],
  seconds:["Study length","Delivery","Seconds for a rehearsal when the brief omits duration"],
  samples:["Reference frames","Review","Minimum overview samples, plus cuts"],
  alternatives:["Alternatives","Review","Rehearsals to compare before the final pass"],
  review:["Review level","Review","Strict requires evidence of matching and a second independent check"],
}
export function CreativeRows(props) {
  const settings = () => creatorState(props.mix)
  return <>
    <PlanRow icon="◈" label="Styles" on={!!props.mix.creativeStyle?.length} extra={props.mix.creativeStyle?.length ? " · " + props.mix.creativeStyle.length : ""}
      click="preferences.styles" right="preferences.styles" action="Choose visual styles" />
    <PlanRow icon={settings().enabled ? "◉" : "○"} label="Creative mode" on={settings().enabled} color={theme.success}
      click="creative.toggle" right="creative.settings" action="Toggle · Right settings" hint="Generation, references, match checks and 3D & animation"/>
    <Show when={settings().enabled}>
      <PlanRow icon={settings().video ? "◉" : "○"} label="Video Creator" on={settings().video} color={theme.success}
        click="video.toggle" right="video.settings" action="Toggle · Right settings" />
    </Show>
    <PlanRow {...antiControl(active().store)} color={theme.success}/>
    <PlanRow {...reaControl()} color={theme.success}/>
    <PlanRow {...reaAnimationControl()} color={theme.success}/>
    <PlanRow {...briefControl(active().store)} color={theme.success}/>
  </>
}

export function CreatorDialog(props) {
  const state = () => creatorState(props.mix())
  const save = patch => props.change({ ...state(), ...patch })
  const menu = () => [
    {title:props.video ? "Video Creator" : "Creative mode", value:"enabled",
      description:props.video ? "Use video direction and review settings on creative work" : "Turn creative preferences on or off. Edit the choices below at any time.",
      footer:state().enabled && (!props.video || state().video) ? "on" : "off"},
    ...(!props.video ? [{title:"Video Creator…",value:"video", description:"Performance, camera, sound, output and review",footer:state().video ? "on" : "off"}] : []),
    {title:"Reuse local media",value:"reuseLocalMedia",category:"References",footer:state().reuseLocalMedia,
      description:"Reuse verified files you already selected. Keep the original source and permissions."},
    {title:"Continue after upload",value:"continueAfterUpload",category:"References",
      footer:state().continueAfterUpload==="off" ? "off" : state().reuseLocalMedia==="off" ? "paused" : "on",
      description:state().reuseLocalMedia==="off" ? "Turn on Reuse local media to use this preference." :
        "Finish the requested work with eligible chat attachments. Required approvals still apply."},
    {title:"Prepare references…",value:"references",category:"References",description:"Choose chat attachments or local files and check missing items"},
    ...["image","video"].map(kind=>{
      const count=allowedSources(state(),kind).length
      return {title:kind==="image"?"Picture generation…":"Video generation…",value:kind+"-sources",
        category:"Generation",description:"Choose sources and models. Right-click for advanced settings.",footer:count?count+" enabled":"none"}
    }),
    ...creatorSwitches.map(({id, key, label, options}) => {
      const current=options.find(option=>option.value===state()[key])
      return {title:label+"…",value:id+".settings",category:key==="negativePrompts"?"Generation":"Match checks",
        footer:current.title,description:current.description}
    }),
    {title:"3D & animation…",value:"production",category:"Production",description:"Choose Blender or C++ and Vulkan, then set the camera and rendering options",footer:state().renderer},
    {title:"Bloodshot…",value:"blood.studio",description:"Editable motion graphics, rendering and picture checks"},
    {title:"Continuity review…",value:"creative.continuity",description:"Check a cut, overlap or change of camera against a reference"},
    ...(props.video?[
      {title:"REA-Media…",value:"rea-animation",description:"Inspect clips and paired studies",footer:reaAnimationControl().on?"on":"off"},
      {title:"REA…",value:"rea",description:"Inspect local source formats",footer:reaControl().on?"on":"off"},
    ]:[]),
    {title:"Check renderers and drivers",value:"drivers",description:"Test Blender, H.264 and Vulkan locally"},
    ...setupOption("creator"),
    {title:"Styles…",value:"styles",description:"First style leads. Give each support one job."},
    {title:"Agent model and variant…",value:"model",description:"Choose explicitly for this tab · provider charges can apply",footer:props.tab.modelLabel()},
    ...Object.keys(labels).filter(key=>props.video || ["fidelity","renderer","finish","samples","alternatives","review"].includes(key)).map(key=>({
      title:labels[key][0],category:labels[key][1],value:key,description:labels[key][2],footer:String(state()[key]),
    })),
    {title:"Preview direction",value:"preview",category:"Check"},
    {title:"Restore quality settings",value:"reset",category:"Check",description:"Keep selected styles and all basic Workflow choices"},
  ]
  const selectedTab=props.tab, session=selectedTab.store.sessionID
  const current=()=>active()===selectedTab && !selectedTab.disposed && selectedTab.store.sessionID===session
  function select(item,advanced=false) {
    if(!current())return
    const key=item.value
    if(key==="enabled")return save(props.video ? toggleVideo(state()) : {enabled:!state().enabled})
    if(key==="video")return props.openVideo()
    if(key==="reuseLocalMedia" || key==="continueAfterUpload")return save({[key]:state()[key]==="on"?"off":"on"})
    if(key==="image-sources"||key==="video-sources")return runCommand(advanced?key+".advanced":key)
    if(creatorSwitches.some(control => key === control.id+".settings"))return runCommand(key)
    if(key==="references")return runCommand("creative.references")
    if(key==="blood.studio" || key==="creative.continuity")return runCommand(key)
    if(key==="production")return runCommand("creative.production")
    if(key==="drivers")return runCommand("creative.drivers")
    if(key==="renderer")return productionChoice(key,state,save,props.video)
    if(key==="rea"||key==="rea-animation")return runCommand(key+".settings")
    if(key==="reset")return save(props.mix().setupId==="video"?videoQuality:defaults)
    if(key===":setup-tools")return openToolSetup("creator")
    if(key==="styles")return runCommand("preferences.styles")
    if(key==="preview")return runCommand("preferences.direction")
    if(key==="model")return runCommand("model.list")
    const choices=creativeOptions[key]
    if(choices)dialog.push(() => <DialogSelect title={labels[key][0]} filter={false} current={String(state()[key])}
      options={choices.map(choice=>({title:String(choice),value:String(choice),choice}))}
      onSelect={option=>{ if(current())save({[key]:option.choice}); dialog.pop() }}/>)
  }
  return <DialogSelect profilePicker title={props.video?"Video Creator":"Creative mode"} options={menu()}
    onSelect={item=>select(item)}
    onRightClick={item=>{if(["image-sources","video-sources","production"].includes(item.value)||creatorSwitches.some(c=>item.value===c.id+".settings"))select(item,true)}}/>
}
