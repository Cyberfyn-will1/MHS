from scripts.audit_curriculum import audit, render


def test_audit_counts_classes_and_flags_missing_source_metadata():
    report = audit({
        "generatedAt": "2026-12-09",
        "subjects": [{
            "name": "Mathematics", "slug": "math", "levelGroup": "O-Level",
            "classes": ["S1", "S2"],
            "topics": [{"classLevel": "S1", "title": "Fractions"}],
        }],
    })
    assert report["subjects"] == 1
    assert report["topics"] == 1
    assert report["topic_totals"]["S1"] == 1
    assert report["subject_totals"]["S1"] == 1
    assert report["declared_class_gaps"] == [("Mathematics", ["S2"])]
    assert report["subjects_without_source_metadata"] == 1
    assert report["topics_without_source_metadata"] == 1


def test_audit_flags_topics_outside_declared_classes_and_duplicate_slugs():
    subject = {
        "name": "Science", "slug": "science", "classes": ["S1"],
        "topics": [{"classLevel": "S3", "source": "verified-source"}],
    }
    report = audit({"subjects": [subject, subject]})
    assert report["duplicate_slugs"] == ["science"]
    assert report["undeclared_topic_classes"] == [("Science", ["S3"]), ("Science", ["S3"])]


def test_render_labels_report_as_structural_not_official_certification():
    report = audit({"generatedAt": "2026-12-09", "subjects": []})
    output = render(report)
    assert "not proof of complete NCDC syllabus alignment" in output
    assert "cannot certify official NCDC completeness" in output
