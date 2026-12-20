"""Inspect structured local files using isolated Python standard-library readers."""
import csv
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


def emit(value):
    print(json.dumps(value, ensure_ascii=False, indent=2))


def extract_docx(file):
    namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with ZipFile(file) as package:
        entry = package.getinfo("word/document.xml")
        if entry.file_size > 16 * 1024 * 1024:
            raise ValueError("The DOCX main body exceeds the inspection limit.")
        with package.open(entry) as stream:
            body = ElementTree.parse(stream)
    for paragraph in body.iter(namespace + "p"):
        fragments = []
        for element in paragraph.iter():
            if element.tag == namespace + "t":
                fragments.append(element.text or "")
            elif element.tag == namespace + "tab":
                fragments.append("\t")
            elif element.tag == namespace + "br":
                fragments.append("\n")
        print("".join(fragments))


def inspect_csv(file, key=None):
    csv.field_size_limit(2 * 1024 * 1024)
    with open(file, encoding="utf-8-sig", newline="") as stream:
        rows = csv.reader(stream, strict=True)
        headers = next(rows, [])
        if not headers or any(not name.strip() for name in headers) or len(set(headers)) != len(headers):
            raise ValueError("The CSV must have a nonempty header row with unique column names.")
        index = headers.index(key) if key is not None else None
        empty = dict.fromkeys(headers, 0)
        seen = set()
        duplicates = missing_keys = malformed = total = 0
        malformed_lines = []
        for row in rows:
            if not row:
                continue
            total += 1
            if len(row) != len(headers):
                malformed += 1
                if len(malformed_lines) < 10:
                    malformed_lines.append(rows.line_num)
                continue
            for name, value in zip(headers, row):
                if not value.strip():
                    empty[name] += 1
            if index is not None:
                value = row[index]
                if not value.strip():
                    missing_keys += 1
                elif value in seen:
                    duplicates += 1
                else:
                    seen.add(value)
    result = {
        "columns": headers, "rows": total, "malformedRows": malformed,
        "firstMalformedRecordEndLines": malformed_lines, "emptyFields": empty,
    }
    if key is not None:
        result.update(keyColumn=key, duplicateKeyRows=duplicates, missingKeyRows=missing_keys)
    emit(result)
    return bool(malformed or duplicates or missing_keys)


REFERENCE_ATTRIBUTES = {
    "a": ("href",), "audio": ("src",), "iframe": ("src",), "img": ("src",),
    "link": ("href",), "script": ("src",), "source": ("src",),
    "track": ("src",), "video": ("src", "poster"),
}


class StaticPage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.references = []
        self.issues = []
        self.external = 0
        self.title = []
        self.in_title = False
        self.lang = ""
        self.has_base = False

    def issue(self, line, message):
        self.issues.append({"line": line, "message": message})

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        line, _ = self.getpos()
        identifier = attributes.get("id")
        if identifier:
            if identifier in self.ids:
                self.issue(line, f"Duplicate id {identifier!r}")
            self.ids.add(identifier)
        if tag == "html":
            self.lang = attributes.get("lang") or ""
        elif tag == "title":
            self.in_title = True
        elif tag == "img" and "alt" not in attributes:
            self.issue(line, "Image is missing an alt attribute.")
        elif tag == "base" and "href" in attributes:
            self.has_base = True
        for attribute in REFERENCE_ATTRIBUTES.get(tag, ()):
            if attributes.get(attribute):
                self.references.append((line, attributes[attribute].strip()))

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)


def review_html(file, root):
    root, file = Path(root), Path(file)
    if not file.is_relative_to(root):
        raise ValueError("The HTML input must be inside the site root.")
    page = StaticPage()
    page.feed(file.read_text(encoding="utf-8-sig"))
    page.close()
    if not "".join(page.title).strip():
        page.issue(None, "The page needs a title.")
    if not page.lang.strip():
        page.issue(None, "The html element needs a language tag.")
    if page.has_base:
        page.issue(None, "A base href needs manual reference review.")
    local = 0
    for line, reference in page.references:
        try:
            url = urlsplit(reference)
        except ValueError:
            page.issue(line, f"Invalid URL {reference!r}")
            continue
        if url.scheme or url.netloc:
            page.external += 1
            continue
        if page.has_base:
            continue
        local += 1
        decoded = unquote(url.path)
        if decoded.startswith("/"):
            target = root / decoded.lstrip("/")
        elif decoded:
            target = file.parent / decoded
        else:
            target = file
        target = target.resolve()
        if not target.is_relative_to(root):
            page.issue(line, f"Reference leaves site root: {reference!r}")
        elif target.is_dir():
            index = (target / "index.html").resolve()
            if not index.is_relative_to(root) or not index.is_file():
                page.issue(line, f"Directory has no local index.html: {reference!r}")
        elif not target.is_file():
            page.issue(line, f"Missing local target: {reference!r}")
        elif target == file and url.fragment and unquote(url.fragment) not in page.ids:
            page.issue(line, f"Missing anchor: {reference!r}")
    emit({"page": str(file.relative_to(root)), "localReferencesChecked": local,
          "externalReferencesSkipped": page.external, "issues": page.issues})
    return bool(page.issues)


def main():
    operation, *arguments = sys.argv[1:]
    operations = {"docx": extract_docx, "csv": inspect_csv, "html": review_html}
    try:
        return int(operations[operation](*arguments) or 0)
    except (OSError, ValueError, KeyError, csv.Error, ElementTree.ParseError, BadZipFile, RuntimeError) as error:
        print(error, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
