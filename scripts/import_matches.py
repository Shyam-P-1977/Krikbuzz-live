"""Rebuild the small archive from Cricsheet's odis_json.zip and t20s_json.zip.
Pass a folder containing both downloads. See https://cricsheet.org/licensing/.
"""
import json
import sys
from pathlib import Path
from zipfile import ZipFile

GAMES = {
    "odis": [1529237, 1529236, 1529235, 1543894, 1543893, 1525666, 1525665, 1525664,
             1528705, 1528704, 1528703, 1550719],
    "t20s": [1525667, 1528710, 1528709, 1528707, 1528706, 1539436, 1539435,
             1539434, 1539433, 1539432, 1529233, 1550709, 1415755],
}
CODES = {"India":"IND", "Sri Lanka":"SL", "South Africa":"SA", "Bangladesh":"BAN",
         "England":"ENG", "Australia":"AUS", "Pakistan":"PAK", "New Zealand":"NZ",
         "West Indies":"WI"}


def convert(game_id, game):
    info = game["info"]
    event = info["event"]
    players = list(dict.fromkeys(p for team in info["players"].values() for p in team))
    suffix = "-W" if info["gender"] == "female" else ""
    teams, squads, innings = [], [], []
    for inn in game["innings"]:
        team = inn["team"]
        teams.append(CODES[team] + suffix)
        squads.append([players.index(p) for p in info["players"][team]])
        balls = []
        for over in inn["overs"]:
            for d in over["deliveries"]:
                assert len(d.get("extras", {})) <= 1 and len(d.get("wickets", [])) <= 1
                # Compact the repeated names. Order matches unpackInnings in archive.js.
                row = [players.index(d[key]) for key in ("batter", "non_striker", "bowler")]
                row.append(d["runs"]["batter"])
                if "extras" in d or "wickets" in d:
                    row.extend([next(iter(d.get("extras", {})), ""), d["runs"]["extras"]])
                if "wickets" in d:
                    wicket = d["wickets"][0]
                    row.extend([wicket["kind"], players.index(wicket["player_out"])])
                balls.append(row)
        innings.append(balls)
    result = info["outcome"]
    margin = next(iter(result["by"]))
    assert "method" not in result and len(teams) == 2
    return dict(id=str(game_id), date=info["dates"][0], series=event["name"],
                number=event.get("match_number"), stage=event.get("stage"),
                city=info.get("city",info["venue"]), venue=info["venue"],
                format="T20I" if info["overs"] == 20 else "ODI",
                overs=info["overs"], teams=teams, squads=squads, players=players,
                toss=info["toss"], star=info["player_of_match"][0],
                winner=CODES[result["winner"]] + suffix,
                margin=f'{result["by"][margin]} {margin}', innings=innings)


if __name__ == "__main__":
    matches = []
    for name, ids in GAMES.items():
        with ZipFile(Path(sys.argv[1]) / f"{name}_json.zip") as archive:
            for n in ids:
                matches.append(convert(n, json.loads(archive.read(f"{n}.json"))))
    matches.sort(key=lambda m: m["date"], reverse=True)
    dest = Path(__file__).resolve().parents[1] / "client/src/data/fixtures.json"
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(json.dumps(matches, separators=(",", ":")) + "\n", encoding="utf8")
