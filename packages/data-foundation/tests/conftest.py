import pytest


@pytest.fixture(autouse=True)
def isolate_source_date_epoch(monkeypatch):
    monkeypatch.delenv("SOURCE_DATE_EPOCH", raising=False)
