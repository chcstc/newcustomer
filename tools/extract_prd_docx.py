import xml.etree.ElementTree as ET
from pathlib import Path


def extract_docx_text(document_xml_path: Path) -> str:
    """
    Extracts visible text from a WordprocessingML document.xml by concatenating all <w:t> nodes.
    Paragraph boundaries are preserved by emitting a newline per <w:p>.
    """

    # Parse XML properly to avoid accidentally capturing markup.
    xml = document_xml_path.read_bytes()
    root = ET.fromstring(xml)

    # WordprocessingML namespace
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}

    text_parts: list[str] = []
    for p in root.findall(".//w:p", ns):
        runs = [t.text for t in p.findall(".//w:t", ns) if t.text]
        if runs:
            text_parts.append("".join(runs).strip())

    # Collapse excessive blank lines a bit (keeps lists readable)
    out_lines: list[str] = []
    blank_run = 0
    for line in "\n".join(text_parts).splitlines():
        if line.strip() == "":
            blank_run += 1
            if blank_run <= 1:
                out_lines.append("")
        else:
            blank_run = 0
            out_lines.append(line)

    return "\n".join(out_lines).strip() + "\n"


def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    xml_path = repo_root / "prd_tmp" / "word" / "document.xml"
    if not xml_path.exists():
        raise SystemExit(f"Missing {xml_path}. Unzip the .docx first.")

    out = extract_docx_text(xml_path)
    out_path = repo_root / "prd_extracted.txt"
    out_path.write_text(out, encoding="utf-8")
    print(f"Wrote {out_path} ({len(out)} chars)")


if __name__ == "__main__":
    main()

