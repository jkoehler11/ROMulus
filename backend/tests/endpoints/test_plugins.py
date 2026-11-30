import json

from fastapi import status
from handler import plugin_handler


def test_get_plugins_requires_a_session(client):
    response = client.get("/api/plugins")

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


def test_get_plugins_is_empty_without_a_shelf(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path / "missing"))

    response = client.get(
        "/api/plugins", headers={"Authorization": f"Bearer {access_token}"}
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == []


def test_get_plugins_returns_the_manifest(client, access_token, tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    folder = tmp_path / "rommdeck"
    folder.mkdir()
    (folder / plugin_handler.MANIFEST_NAME).write_text(
        json.dumps(
            {
                "id": "rommdeck",
                "name": "RommDeck",
                "version": "1.0.0",
                "description": "Play on the device RommDeck manages.",
                "homepage": "https://github.com/s0liton/RommDeck",
                "actions": [
                    {
                        "id": "open",
                        "label": "Open in RommDeck",
                        "icon": "mdi-monitor",
                        "url": "rommdeck://open?rom={rom_id}&platform={platform_slug}",
                        "open": "new-tab",
                        "platforms": ["ngc", "wii"],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    response = client.get(
        "/api/plugins", headers={"Authorization": f"Bearer {access_token}"}
    )

    assert response.status_code == status.HTTP_200_OK
    plugins = response.json()
    assert len(plugins) == 1
    assert plugins[0]["id"] == "rommdeck"
    action = plugins[0]["actions"][0]
    assert action["url"] == "rommdeck://open?rom={rom_id}&platform={platform_slug}"
    assert action["platforms"] == ["ngc", "wii"]
    assert action["image"] is None


def test_get_plugin_facts_fills_a_panel_from_its_source(
    client, access_token, rom, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    folder = tmp_path / "emuready"
    folder.mkdir()
    (folder / plugin_handler.MANIFEST_NAME).write_text(
        json.dumps(
            {
                "id": "emuready",
                "name": "EmuReady",
                "settings": [
                    {
                        "key": "base_url",
                        "label": "Address",
                        "type": "url",
                        "default": "https://example.com",
                    }
                ],
                "actions": [
                    {
                        "id": "open",
                        "label": "Open",
                        "url": "{setting.base_url}/listings",
                    }
                ],
                "facts": [
                    {
                        "id": "handheld",
                        "label": "Handheld reports",
                        "action": "open",
                        "url": "{setting.base_url}/api/listings",
                        "query": {"input": '{"json":{"search":"{rom_name}"}}'},
                        "list_path": "listings",
                        "group_by": "emulator",
                        "rating_field": "rating",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    from handler import plugin_facts

    monkeypatch.setattr(
        plugin_facts,
        "_fetch",
        lambda url: {
            "listings": [
                {"emulator": "Dolphin", "rating": "Perfect"},
                {"emulator": "Dolphin", "rating": "Great"},
            ]
        },
    )
    monkeypatch.setattr(plugin_facts, "refused_source", lambda url: None)
    plugin_facts.forget_all()

    response = client.get(
        f"/api/plugins/emuready/facts?rom_id={rom.id}",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    fact = response.json()["facts"][0]
    assert fact["label"] == "Handheld reports"
    assert fact["total"] == 2
    assert fact["groups"][0]["key"] == "Dolphin"
    assert fact["groups"][0]["counts"] == {"Perfect": 1, "Great": 1}


def test_the_panels_of_a_hidden_game_are_not_filled(
    client, access_token, rom, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    folder = tmp_path / "emuready"
    folder.mkdir()
    (folder / plugin_handler.MANIFEST_NAME).write_text(
        json.dumps(
            {
                "id": "emuready",
                "name": "EmuReady",
                "actions": [
                    {"id": "open", "label": "Open", "url": "https://example.com"}
                ],
                "facts": [
                    {
                        "id": "handheld",
                        "label": "Handheld reports",
                        "action": "open",
                        "url": "https://example.com/api/listings",
                        "list_path": "listings",
                        "group_by": "emulator",
                        "rating_field": "rating",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    from handler import plugin_facts
    from handler.auth import dependencies

    asked: list[str] = []

    def fake_fetch(url: str):
        asked.append(url)
        return {"listings": [{"emulator": "Dolphin", "rating": "Perfect"}]}

    class Hidden:
        def allows(self, rom) -> bool:
            return False

    monkeypatch.setattr(
        dependencies, "get_rom_visibility_filter", lambda request: Hidden()
    )
    monkeypatch.setattr(plugin_facts, "_fetch", fake_fetch)
    monkeypatch.setattr(plugin_facts, "refused_source", lambda url: None)
    plugin_facts.forget_all()

    response = client.get(
        f"/api/plugins/emuready/facts?rom_id={rom.id}",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    # The same answer a missing game gets, and the source is never asked: a
    # hidden game must not leak its compatibility through a panel.
    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert asked == []


def test_the_plugin_list_says_a_panel_exists_without_its_source(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    folder = tmp_path / "emuready"
    folder.mkdir()
    (folder / plugin_handler.MANIFEST_NAME).write_text(
        json.dumps(
            {
                "id": "emuready",
                "name": "EmuReady",
                "actions": [
                    {"id": "open", "label": "Open", "url": "https://example.com"}
                ],
                "facts": [
                    {
                        "id": "handheld",
                        "label": "Handheld reports",
                        "action": "open",
                        "url": "https://example.com/secret-path",
                        "list_path": "listings",
                        "group_by": "emulator",
                        "rating_field": "rating",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    response = client.get(
        "/api/plugins", headers={"Authorization": f"Bearer {access_token}"}
    )

    plugin = response.json()[0]
    assert plugin["facts"] == [
        {
            "id": "handheld",
            "label": "Handheld reports",
            "slot": "game.details",
            "action": "open",
        }
    ]
    assert "secret-path" not in response.text


SOURCE = "https://example.com/rommdeck/plugin.json"


def _shelf_plugin(tmp_path, version="1.0.0", source=True):
    """Write one installed plugin, with the source an install from a URL records."""
    folder = tmp_path / "rommdeck"
    folder.mkdir()
    (folder / plugin_handler.MANIFEST_NAME).write_text(
        json.dumps(
            {
                "id": "rommdeck",
                "name": "RommDeck",
                "version": version,
                "actions": [
                    {
                        "id": "open",
                        "label": "Open in RommDeck",
                        "url": "rommdeck://open?rom={rom_id}",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    if source:
        (folder / plugin_handler.SOURCE_NAME).write_text(
            json.dumps({"url": SOURCE}), encoding="utf-8"
        )
    return folder


def _newer_manifest(version="1.1.0"):
    return {
        "id": "rommdeck",
        "name": "RommDeck",
        "version": version,
        "actions": [
            {
                "id": "open",
                "label": "Open in RommDeck",
                "url": "rommdeck://open?rom={rom_id}",
            }
        ],
    }


def test_the_update_check_requires_a_session(client):
    response = client.get("/api/plugins/rommdeck/update")

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


def test_the_update_check_answers_with_what_the_source_publishes(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    _shelf_plugin(tmp_path)
    monkeypatch.setattr(
        plugin_handler, "_fetch_json", lambda *args: _newer_manifest()
    )

    response = client.get(
        "/api/plugins/rommdeck/update",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["installed_version"] == "1.0.0"
    assert body["latest_version"] == "1.1.0"
    assert body["update_available"] is True
    assert body["note"] is None


def test_the_update_check_of_a_plugin_that_is_not_installed_is_404(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))

    response = client.get(
        "/api/plugins/nowhere/update",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_an_editor_cannot_check_for_updates(
    client, editor_headers, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    _shelf_plugin(tmp_path)

    response = client.get("/api/plugins/rommdeck/update", headers=editor_headers)

    assert response.status_code == status.HTTP_403_FORBIDDEN


def test_updating_installs_the_version_the_source_publishes(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    folder = _shelf_plugin(tmp_path)
    monkeypatch.setattr(
        plugin_handler, "_fetch_json", lambda *args: _newer_manifest()
    )

    response = client.post(
        "/api/plugins/rommdeck/update",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["version"] == "1.1.0"
    written = json.loads(
        (folder / plugin_handler.MANIFEST_NAME).read_text(encoding="utf-8")
    )
    assert written["version"] == "1.1.0"


def test_updating_an_unknown_plugin_is_404(client, access_token, tmp_path, monkeypatch):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))

    response = client.post(
        "/api/plugins/nowhere/update",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_updating_a_plugin_whose_source_is_not_newer_is_refused(
    client, access_token, tmp_path, monkeypatch
):
    monkeypatch.setattr(plugin_handler, "PLUGINS_BASE_PATH", str(tmp_path))
    _shelf_plugin(tmp_path)
    monkeypatch.setattr(
        plugin_handler, "_fetch_json", lambda *args: _newer_manifest("1.0.0")
    )

    response = client.post(
        "/api/plugins/rommdeck/update",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "already at 1.0.0" in response.json()["detail"]

