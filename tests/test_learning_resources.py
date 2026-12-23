from mhs.services.learning_resources import list_resources, validate_record


def valid_resource():
    return {
        "subject": "Physics", "level": "S2", "topic": "Forces",
        "provider": "PhET", "url": "https://phet.colorado.edu/en/simulations/forces-and-motion-basics",
        "language": "en", "resource_type": "simulation",
        "purpose": "Explore balanced and unbalanced forces.",
        "source": "Provider page reviewed by MHS",
        "reviewed_at": "2026-12-23", "status": "verified",
    }


def test_resource_requires_verified_record_and_safe_https_host():
    record = valid_resource()
    assert validate_record(record)
    record["status"] = "pending"
    assert not validate_record(record)
    record = valid_resource()
    record["url"] = "http://phet.colorado.edu/simulations"
    assert not validate_record(record)
    record = valid_resource()
    record["url"] = "https://unknown-example.invalid/video"
    assert not validate_record(record)


def test_resource_filtering_uses_subject_level_and_topic(tmp_path, monkeypatch):
    import mhs.services.learning_resources as resources
    first = valid_resource()
    second = valid_resource()
    second.update({"subject": "Biology", "level": "S3", "topic": "Cells"})
    pending = valid_resource()
    pending["status"] = "pending"
    catalog = tmp_path / "catalog.json"
    catalog.write_text(__import__("json").dumps({"resources": [first, second, pending]}), encoding="utf-8")
    monkeypatch.setattr(resources, "CATALOG", catalog)
    assert [item["topic"] for item in list_resources(subject="physics", level="S2")] == ["Forces"]
    assert [item["subject"] for item in list_resources(topic="cell")] == ["Biology"]


def test_empty_catalog_returns_no_resources(tmp_path, monkeypatch):
    import mhs.services.learning_resources as resources
    catalog = tmp_path / "empty.json"
    catalog.write_text('{"version":1,"resources":[]}', encoding="utf-8")
    monkeypatch.setattr(resources, "CATALOG", catalog)
    assert list_resources() == []
