#!/usr/bin/env python3
"""Audit curriculum coverage from the generated JSON without inventing syllabus mappings."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEVELS = ("S1", "S2", "S3", "S4", "S5", "S6")
SOURCE_FIELDS = ("source", "source_url", "ncdc_reference", "syllabus_version", "learning_outcomes")


def audit(payload: dict) -> dict:
    subjects = payload.get("subjects", [])
    topic_totals = Counter()
    subject_totals = Counter()
    rows = []
    slugs = [str(item.get("slug", "")) for item in subjects]
    duplicate_slugs = sorted(slug for slug, count in Counter(slugs).items() if slug and count > 1)
    no_subject_source = 0
    topics_without_source = 0
    declared_class_gaps = []
    undeclared_topic_classes = []

    for subject in sorted(subjects, key=lambda item: str(item.get("name", "")).casefold()):
        declared = list(subject.get("classes") or [])
        topics = subject.get("topics") or []
        by_class = {level: sum(1 for topic in topics if topic.get("classLevel") == level)
                    for level in LEVELS}
        for level, count in by_class.items():
            topic_totals[level] += count
            if count:
                subject_totals[level] += 1
        gaps = [level for level in declared if by_class.get(level, 0) == 0]
        outside = sorted({str(topic.get("classLevel")) for topic in topics
                          if topic.get("classLevel") not in declared})
        if gaps:
            declared_class_gaps.append((subject.get("name", ""), gaps))
        if outside:
            undeclared_topic_classes.append((subject.get("name", ""), outside))
        if not any(subject.get(field) for field in SOURCE_FIELDS):
            no_subject_source += 1
        topics_without_source += sum(
            1 for topic in topics if not any(topic.get(field) for field in SOURCE_FIELDS)
        )
        rows.append({
            "name": subject.get("name", ""),
            "slug": subject.get("slug", ""),
            "level": subject.get("levelGroup", ""),
            "declared": declared,
            "topics": len(topics),
            "by_class": by_class,
            "gaps": gaps,
            "outside": outside,
        })

    return {
        "generated_at": payload.get("generatedAt"),
        "subjects": len(subjects),
        "topics": sum(len(item.get("topics") or []) for item in subjects),
        "topic_totals": dict(topic_totals),
        "subject_totals": dict(subject_totals),
        "rows": rows,
        "duplicate_slugs": duplicate_slugs,
        "declared_class_gaps": declared_class_gaps,
        "undeclared_topic_classes": undeclared_topic_classes,
        "subjects_without_source_metadata": no_subject_source,
        "topics_without_source_metadata": topics_without_source,
    }


def render(report: dict) -> str:
    lines = [
        "# Curriculum coverage audit",
        "",
        f"Generated from `data/curriculum/curriculum.json` (data timestamp: {report['generated_at']}).",
        "",
        "## Coverage snapshot",
        "",
        f"- Subjects: **{report['subjects']}**",
        f"- Topics: **{report['topics']}**",
        "- This is a structural coverage count, not proof of complete NCDC syllabus alignment.",
        "",
        "| Level | Topics | Subjects with at least one topic |",
        "|---|---:|---:|",
    ]
    for level in LEVELS:
        lines.append(f"| {level} | {report['topic_totals'].get(level, 0)} | {report['subject_totals'].get(level, 0)} |")
    lines += [
        "",
        "## Subject-by-level matrix",
        "",
        "| Subject | Level group | Declared classes | S1 | S2 | S3 | S4 | S5 | S6 | Topics |",
        "|---|---|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in report["rows"]:
        declared = ", ".join(row["declared"])
        counts = " | ".join(str(row["by_class"][level]) for level in LEVELS)
        lines.append(f"| {row['name']} | {row['level']} | {declared} | {counts} | {row['topics']} |")
    lines += [
        "",
        "## Data-quality findings",
        "",
        f"- Duplicate subject slugs: {len(report['duplicate_slugs'])}.",
        f"- Subjects with declared classes but no topic in one or more declared classes: {len(report['declared_class_gaps'])}.",
        f"- Subjects with topics outside their declared class list: {len(report['undeclared_topic_classes'])}.",
        f"- Subjects without source/NCDC traceability fields: {report['subjects_without_source_metadata']} of {report['subjects']}.",
        f"- Topics without source/NCDC traceability fields: {report['topics_without_source_metadata']} of {report['topics']}.",
        "",
        "## Interpretation and next steps",
        "",
        "The generated bank contains topic records across S1-S6. The JSON records identify the class level for each topic, but do not carry NCDC syllabus codes, official learning-outcome references, syllabus version metadata, or topic-level source citations. Therefore this audit cannot certify official NCDC completeness or accuracy.",
        "",
        "Before claiming full curriculum coverage, map each topic to the applicable official NCDC syllabus document and version, record the syllabus code/outcome and source URL, have a subject specialist review the mapping, and add missing topics only from verified source material. Keep O-Level and A-Level subjects distinct where the data has separate subject entries.",
        "",
        "## Provenance",
        "",
        "The generated JSON is built by `scripts/build_curriculum.mjs` from local reference project files under `reference/interactive-uneb-revision-platform/src/db/curriculum/`. The provenance is recorded here so it is not mistaken for direct NCDC source material.",
        "",
    ]
    if report["duplicate_slugs"]:
        lines.append("Duplicate slugs: " + ", ".join(report["duplicate_slugs"]))
    if report["declared_class_gaps"]:
        lines.append("")
        lines.append("Declared-class gaps:")
        lines.extend(f"- {name}: {', '.join(gaps)}" for name, gaps in report["declared_class_gaps"])
    if report["undeclared_topic_classes"]:
        lines.append("")
        lines.append("Topics outside declared classes:")
        lines.extend(f"- {name}: {', '.join(levels)}" for name, levels in report["undeclared_topic_classes"])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "data/curriculum/curriculum.json")
    parser.add_argument("--output", type=Path, default=ROOT / "docs/CURRICULUM_COVERAGE_AUDIT.md")
    args = parser.parse_args()
    payload = json.loads(args.input.read_text(encoding="utf-8"))
    report = audit(payload)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render(report), encoding="utf-8")
    print(f"Audited {report['subjects']} subjects and {report['topics']} topics; report: {args.output}")


if __name__ == "__main__":
    main()
