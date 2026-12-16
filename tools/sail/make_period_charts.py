"""Build the period charts: what each Sail mission's navigators already had on paper.

Output: static/sail/assets/period_charts/<missionId>.json  ->  [feature, ...]
A feature is { kind: 'charted' | 'rumored', label, note, at: [lat, lon], lines: [[[lat, lon], ...], ...] }.

Charted coasts are traced from the game's own land layer (assets/tiles/chart_coast.png, 20 px per
degree) inside a box, optionally only the shores facing one way (the side a ship sailed past), and
then moved by the historical error (a shift, or a shear for coasts drawn trending the wrong way).
Rumoured lands are drawn by hand. Sizes and errors are approximate: they show the kind of mistake
on the old charts, not a facsimile of one map.

Run from the repo root:  python tools/sail/make_period_charts.py
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from skimage import measure

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "static" / "sail" / "assets" / "tiles" / "chart_coast.png"
OUT = ROOT / "static" / "sail" / "assets" / "period_charts"
PPD, MIN_LON, MAX_LAT = 20, 5, 73   # chart_coast.png runs from 5 E all the way round to 365 E

# ---- charted coasts ---------------------------------------------------------------------------
# box: (latMin, latMax, lonMin, lonMax). facing: shores whose sea lies that way (N, S, E, W), or all.
# shift: (dLat, dLon). shear: (latFrom, latTo, amp) -> coast pushed up to amp degrees east (+) or west (-).

def C(label, box, note, facing=None, shift=(0, 0), shear=None, at=None, minlen=4):
    return dict(kind="charted", label=label, box=box, note=note, facing=facing, shift=shift, shear=shear, at=at, minlen=minlen)

def R(label, lines, note, at=None):
    return dict(kind="rumored", label=label, lines=lines, note=note, at=at)

def ellipse(lat, lon, rlat, rlon, n=28, wobble=0.12, seed=1):
    rng = np.random.default_rng(seed)
    pts = []
    for i in range(n + 1):
        a = 2 * np.pi * (i % n) / n
        w = 1 + wobble * np.sin(3 * a + seed) + wobble * 0.5 * np.sin(5 * a + 2 * seed)
        pts.append([round(lat + np.sin(a) * rlat * w, 2), round(lon + np.cos(a) * rlon * w, 2)])
    return pts

EUROPE_AFRICA = [
    C("Coasts of Europe", (36, 60, 348, 382), "Long known to every pilot.", facing=None, at=(46, 352), minlen=6),
    C("Coast of Africa (Portuguese)", (3, 36, 340, 372), "Charted by Portuguese captains, cape by cape, in the 1400s.", facing="W", at=(20, 346)),
    C("Atlantic islands", (14, 40, 330, 347), "Madeira, the Canaries, the Azores and Cape Verde: all on the charts.", at=(33, 335), minlen=2),
]
ATLANTIC_AMERICAS = [
    C("Coast of Brazil", (-35, 6, 300, 330), "Portuguese charts.", facing="E", at=(-12, 326)),
    C("Río de la Plata to the Strait", (-53, -35, 290, 305), "Spanish charts.", facing="E", at=(-44, 298)),
    C("The West Indies", (10, 28, 275, 300), "Spanish charts.", at=(20, 290), minlen=2),
    C("Coasts of North America", (25, 50, 278, 307), "English, French and Spanish charts.", facing="E", at=(38, 294)),
    C("Strait of Magellan", (-55, -51.5, 284, 292), "Magellan, 1520.", at=(-52, 285.5), minlen=2),
]
# The Indian Ocean as the Portuguese charted it in the 1500s (Dias, da Gama and after)
PORTUGUESE_INDIES = [
    C("West coast of Africa (Portuguese)", (-35, 4, 5, 20), "Diogo Cão and Bartolomeu Dias charted it in the 1480s.", facing="W", at=(-16, 6)),
    C("Cape of Good Hope (Dias, 1488)", (-35.5, -31, 17, 28), "Dias called it the Cape of Storms. The King renamed it the Cape of Good Hope: the way to India.", facing="S", at=(-37.2, 17)),
    C("East Africa (Portuguese)", (-31, 12, 30, 52), "Vasco da Gama's route to India in 1498: Mozambique, Mombasa, Malindi.", facing="E", at=(-6, 46)),
    C("Madagascar (Portuguese)", (-26, -11.5, 43, 51), "The island of São Lourenço, roughly charted.", at=(-27.2, 44), minlen=6),
    C("India and Ceylon (Portuguese)", (5, 24, 68, 82.5), "Goa, Calicut, Cochin: Portugal's Indies.", facing="W", at=(16, 66)),
    C("Malacca and Sumatra (Portuguese)", (-6, 7, 95, 104.5), "Malacca, taken in 1511, held the gate to the spice trade.", at=(7.5, 94), minlen=6),
    C("Java, north coast", (-9, -5.5, 105, 115), "The Portuguese knew Java's northern ports. Its south coast was unknown.", facing="N", at=(-4.8, 106)),
]
# By the 1770s the Dutch had charted the whole route to the East Indies
DUTCH_INDIES = [
    C("Cape of Good Hope (Dutch colony)", (-35.5, -28, 15, 33), "The Dutch East India Company's halfway house, since 1652.", at=(-37.2, 17)),
    C("East Africa and Madagascar", (-28, 12, 30, 51), "Portuguese and Dutch charts.", facing="E", at=(-6, 46)),
    C("Mauritius and Bourbon", (-21.5, -19.8, 55, 58), "French islands on the way to India.", at=(-22.3, 55.5), minlen=2),
    C("India and Ceylon", (5, 24, 68, 92), "Charted by the Portuguese, Dutch, French and English.", at=(16, 66)),
    C("Sumatra and Java (Dutch)", (-9, 6, 95, 115), "The Dutch East Indies: Batavia was their capital.", at=(-10, 103)),
    C("Timor and the Banda Sea (Dutch)", (-10.5, -3, 115, 132), "Dutch charts of the spice islands.", at=(-11.2, 118), minlen=2),
]

CHILE_PERU_SPANISH = C("Chile and Peru (Spanish charts)", (-44, 5, 278, 292),
                       "Spanish pilots' coast of Chile and Peru: fairly good by now.", facing="W", at=(-25, 282))

MISSIONS = {
    "columbus": [
        *EUROPE_AFRICA,
        R("Antillia, Isle of the Seven Cities", [ellipse(29, 318, 3.2, 1.6, seed=3)],
          "Shown on charts since the 1420s: a great island far out in the Ocean Sea, settled (so the story went) by seven bishops fleeing the Moors.", at=(29, 320.5)),
        R("Cipangu (Japan)?", [ellipse(28, 298, 5.5, 4.0, seed=5)],
          "Where Columbus reckoned Japan should be: about 2,400 miles west of the Canaries. The real Japan is half a world further on.", at=(34.5, 294)),
        R("St Brendan's Isle", [ellipse(25, 330, 1.2, 1.0, seed=7)],
          "The island an Irish monk was said to have found. It moved about from chart to chart.", at=(23.5, 330)),
        R("Hy-Brasil", [ellipse(51.5, 345.5, 0.8, 1.6, seed=9)], "A round island west of Ireland, seen only once every seven years.", at=(52.5, 344)),
    ],
    "magellan": [
        *EUROPE_AFRICA,
        C("Coast of Brazil", (-35, 6, 300, 330), "Portuguese charts (Cabral, 1500).", facing="E", at=(-12, 326)),
        C("Río de la Plata", (-36.5, -33.5, 300, 306), "Solís, 1516: he thought it might be the strait.", at=(-34, 301), minlen=2),
        C("The West Indies", (10, 28, 275, 300), "Columbus and those who followed him.", at=(20, 290), minlen=2),
        R("The strait to the South Sea?", [[[-40.5, 297.0], [-40.0, 293.0], [-40.5, 289.0], [-40.0, 285.0]],
                                           [[-42.0, 297.0], [-41.6, 293.0], [-42.0, 289.0], [-41.6, 285.0]]],
          "Schöner's globe of 1515 shows a passage through the continent at about 40° S. Nobody had sailed it.", at=(-38.8, 286)),
        R("Southern land", [[[-44, 300], [-45, 293], [-46.5, 287], [-48, 280], [-52, 272]]],
          "Land was expected south of any strait: part of a great southern continent.", at=(-47.5, 291)),
        R("The Spice Islands (Moluccas)", [ellipse(0.5, 128, 2.5, 2.5, seed=11)],
          "The prize: cloves and nutmeg. Spain claimed they lay in her half of the world; nobody could measure the longitude to prove it.", at=(3.5, 124)),
        *PORTUGUESE_INDIES,
    ],
    "drake": [
        *ATLANTIC_AMERICAS,
        C("Chile (Spanish and Ortelius, 1570)", (-50, -18, 280, 292),
          "On the charts Drake carried, Chile's coast ran away to the north-west. It really runs almost due north, so his ships found it far east of where the chart said.",
          facing="W", shear=(-52, -16, -5.5), at=(-34, 276)),
        C("Peru and New Spain (Spanish)", (-18, 32, 245, 292), "Spanish charts of the treasure coast.", facing="W", at=(5, 272)),
        R("Terra Australis", [[[-55.5, 300], [-56.0, 294], [-55.0, 290], [-55.6, 286], [-57.0, 280], [-59.5, 270]],
                               [[-55.5, 300], [-57.0, 306], [-59.0, 315]]],
          "Ortelius (1570) drew the land south of the Strait as the shore of a vast southern continent. Drake, blown south, found open sea instead.", at=(-58.5, 286)),
        R("Strait of Anián", [[[58, 226], [61, 232], [63, 240], [64, 250]], [[57, 227], [60, 233], [62, 241], [63, 250]]],
          "A passage over the top of America, back to the Atlantic, shown on many charts. Drake went looking for it in 1579.", at=(55.5, 233)),
        *EUROPE_AFRICA,
        *PORTUGUESE_INDIES,
        C("The Moluccas (Portuguese)", (-1, 2, 126.5, 128.5), "The clove islands, Ternate and Tidore.", at=(2.5, 126), minlen=2),
        R("Java joined to the southern land?", [[[-9.0, 106.5], [-10.5, 110], [-11.5, 115], [-13, 120], [-15.5, 128]]],
          "Mercator's world map (1569) leaves Java's south coast open, perhaps running on into the great southern continent. Drake sailed round it and found open sea.", at=(-12.8, 109)),
    ],
    "wager": [
        *EUROPE_AFRICA,
        C("Coast of Brazil and Patagonia", (-52, 6, 292, 330), "Charted for two centuries.", facing="E", at=(-20, 324)),
        C("Strait of Magellan and Le Maire", (-56, -51.5, 284, 297), "Magellan, Le Maire and Schouten, Narborough.", at=(-56.5, 291), minlen=2),
        C("Chile and Peru (Spanish)", (-44, 5, 278, 292), "Spanish charts.", facing="W", at=(-25, 282)),
        C("Juan Fernández", (-34.2, -33.2, 280, 282), "Water and fresh meat: Anson's goal after the Horn.", at=(-33, 278.5), minlen=2),
        R("West coast of Patagonia: badly charted", [[[-52, 285.2], [-49, 284.4], [-47, 284.0], [-45, 284.6]]],
          "Between the Strait and Chiloé the charts were vague and placed the coast too far west. The Wager was wrecked on it in 1741.", at=(-48, 279)),
    ],
    "crusoe": [
        *EUROPE_AFRICA,
        *ATLANTIC_AMERICAS[:4],
        R("Hy-Brasil", [ellipse(51.5, 345.5, 0.8, 1.6, seed=9)], "A phantom island west of Ireland, still on some charts.", at=(52.5, 344)),
    ],
    "darwin": [
        *EUROPE_AFRICA,
        *ATLANTIC_AMERICAS,
        CHILE_PERU_SPANISH,
        C("Galápagos", (-1.6, 0.8, 268, 271), "Charted roughly by buccaneers and whalers.", at=(1.5, 268), minlen=2),
        *DUTCH_INDIES,
        C("New Holland (Flinders, 1803)", (-39, -10.5, 113, 154), "Matthew Flinders sailed right round it and named it Australia.", at=(-25, 112)),
        C("Cocos (Keeling) Islands", (-12.3, -11.8, 96.7, 97.0), "Found by William Keeling in 1609, hardly charted since.", at=(-11.6, 96.2), minlen=2),
    ],
    "shackleton": [
        C("South Georgia (Cook, 1775)", (-55.2, -53.8, 321.5, 324.5), "Cook charted the north coast; the inland mountains were never crossed.", facing="N", at=(-53.5, 321.5)),
        C("South Shetlands and Elephant Island", (-63.5, -60.5, 293, 306), "Sealers' charts.", at=(-60.2, 296), minlen=2),
        C("Tierra del Fuego", (-56, -52, 286, 296), "Well charted.", at=(-52, 290), minlen=2),
        C("Falkland Islands", (-52.6, -50.8, 298.5, 302.2), "Well charted.", at=(-50.6, 300), minlen=2),
    ],
    "bligh": [
        C("Tonga (Cook)", (-22, -15, 184, 187), "The Friendly Islands: Cook charted them in the 1770s.", at=(-22.4, 186), minlen=2),
        C("New Hebrides (Cook, 1774)", (-20.5, -13, 166, 170.5), "Charted by Cook.", at=(-12.5, 166.5), minlen=2),
        C("New Caledonia (Cook, 1774)", (-23, -19.5, 163.5, 167.5), "Charted by Cook.", at=(-23.5, 165), minlen=2),
        C("East coast of New Holland (Cook, 1770)", (-38, -10.5, 142, 154), "Cook's running survey, up to Cape York and through Endeavour Strait.", facing="E", at=(-25, 154.5)),
        C("Timor (Dutch)", (-10.5, -8, 123, 127.5), "The Dutch post at Coupang: help, if you can reach it.", at=(-11, 123), minlen=2),
        C("New Guinea, south coast", (-9.5, -5, 137, 147), "Dutch and Cook.", facing="S", at=(-6, 140)),
        R("Fiji: hardly known", [ellipse(-17.6, 178.6, 1.6, 1.8, seed=13)],
          "Tasman glimpsed reefs here in 1643 and Cook touched one outlying island. The rest was blank: Bligh charted it from the open launch.", at=(-19.8, 177)),
    ],
    "cook": [
        C("Tahiti (Wallis, 1767)", (-17.9, -17.4, 210.6, 211.0), "Wallis found it two years before you.", at=(-17.0, 210.7), minlen=2),
        C("Society Islands, Tuamotus (Bougainville, Byron)", (-17.0, -14.0, 207.5, 213.5), "Partly charted.", at=(-14, 208), minlen=2),
        C("Tonga (Tasman, 1643)", (-21.5, -18.5, 184.5, 186), "Tasman's 'Amsterdam' and 'Rotterdam'.", at=(-21.8, 186.5), minlen=2, shift=(0, -0.7)),
        C("Marquesas (Mendaña, 1595)", (-10.6, -8, 219.5, 221.5), "Mendaña's islands.", at=(-8, 222), minlen=2, shift=(0.3, 0.6)),
        C("Easter Island (Roggeveen, 1722)", (-27.3, -27.0, 250.5, 251.0), "Roggeveen, Easter Day 1722.", at=(-26.5, 251.5), minlen=2),
        C("Staten Landt (Tasman, 1642)", (-42.7, -34.3, 170.5, 175.0),
          "Tasman sailed up one coast in 1642 and never landed. Nobody knew if it was two islands, one, or the tip of a continent.",
          facing="W", at=(-38, 168.5)),
        C("Van Diemen's Land (Tasman, 1642)", (-43.8, -40.5, 144.5, 148.6), "Tasman again. Is it joined to New Holland?", facing="S", at=(-44.3, 144)),
        C("New Holland, west coast (Dutch)", (-35.5, -13.0, 112, 129.5), "Dutch ships bound for Java ran into it, and sometimes onto it.", facing="W", at=(-26, 111.5)),
        C("New Holland, north coast (Dutch)", (-17.5, -10.5, 127, 142), "Dutch charts of the Gulf of Carpentaria.", facing="N", at=(-10.2, 131)),
        C("New Guinea, south coast (Dutch)", (-9.5, -5, 137, 143), "Dutch charts.", facing="S", at=(-5, 140)),
        C("Espíritu Santo (Quirós, 1606)", (-15.8, -14.6, 166.5, 167.3), "Quirós named it Austrialia del Espíritu Santo and thought it the southern continent.", at=(-14.0, 166.2), minlen=2),
        C("Juan Fernández", (-34.2, -33.2, 280, 282), "Spanish charts.", at=(-33, 278.5), minlen=2),
        CHILE_PERU_SPANISH,
        C("Cape Horn and the Strait", (-56, -51.5, 284, 297), "Magellan, Le Maire and Schouten.", at=(-56.5, 291), minlen=2),
        R("Terra Australis Incognita", [[[-47, 178.5], [-41, 184], [-36, 193], [-33, 205], [-30.5, 225], [-29, 245], [-30.5, 262], [-34, 272], [-38, 268]]],
          "The Great Southern Continent. Dalrymple (1767) argued it must exist to balance the lands of the north. Finding it is your secret orders.", at=(-41, 220)),
        R("Davis Land", [[[-27.0, 262.6], [-27.6, 263.5], [-28.2, 264.6], [-27.9, 265.6]]],
          "Low sandy land seen by the buccaneer Edward Davis in 1687, some 500 leagues west of Chile. Dampier thought it the coast of the southern continent.", at=(-29.2, 262)),
        R("Joined to New Holland?", [[[-40.6, 146.0], [-39.4, 146.3], [-38.6, 146.4]], [[-10.9, 142.5], [-10.0, 142.6], [-9.2, 142.7]]],
          "On the Dutch charts Van Diemen's Land and New Guinea may both be joined to New Holland. Nobody had sailed between.", at=(-37.5, 147)),
        R("Cape Circumcision", [[[-54.2, 362.8], [-54.5, 363.6], [-54.3, 364.3]]],
          "Bouvet saw a cape here in 1739 through fog and ice: the tip of the southern continent?", at=(-55.5, 359)),
        *DUTCH_INDIES,
        R("Kerguelen's 'South France'", [ellipse(-48.8, 69.5, 2.2, 4.5, seed=17)],
          "In 1772 the Frenchman Kerguelen reported a rich southern land here. Cook went looking for the southern continent the next year, east of the Cape.", at=(-45.8, 64)),
    ],
}


def load_land():
    a = np.asarray(Image.open(SRC))[..., 3] > 0
    # The map goes all the way round: repeat its western half past 365 E, so a box may run on
    # across the seam (Europe and Africa straddle 5 E)
    return np.concatenate([a, a[:, : a.shape[1] // 2]], axis=1)


def to_ll(r, c):
    return MAX_LAT - (r + 0.5) / PPD, MIN_LON + (c + 0.5) / PPD


def trace(land, f):
    lat0, lat1, lon0, lon1 = f["box"]
    r0, r1 = int((MAX_LAT - lat1) * PPD), int(np.ceil((MAX_LAT - lat0) * PPD))
    c0, c1 = int((lon0 - MIN_LON) * PPD), int(np.ceil((lon1 - MIN_LON) * PPD))
    r0, c0 = max(r0, 0), max(c0, 0)
    sub = land[r0:r1, c0:c1].astype(float)
    pad = np.pad(sub, 1, constant_values=0)
    lines = []
    for cont in measure.find_contours(pad, 0.5):
        cont = cont - 1  # undo the pad
        # The box's own edge is not a coast
        H, W = sub.shape
        keep = (cont[:, 0] > 0.6) & (cont[:, 0] < H - 1.6) & (cont[:, 1] > 0.6) & (cont[:, 1] < W - 1.6)
        if f["facing"]:
            dr, dc = {"N": (-1.5, 0), "S": (1.5, 0), "E": (0, 1.5), "W": (0, -1.5)}[f["facing"]]
            for i, (r, c) in enumerate(cont):
                rr, cc = int(round(r + dr)), int(round(c + dc))
                inside = 0 <= rr < sub.shape[0] and 0 <= cc < sub.shape[1]
                keep[i] = keep[i] and inside and sub[rr, cc] == 0
        # split into runs of kept points
        run = []
        for ok, p in zip(keep, cont):
            if ok:
                run.append(p)
            elif run:
                lines.append(np.array(run)); run = []
        if run:
            lines.append(np.array(run))
    out = []
    for ln in lines:
        if len(ln) < f["minlen"]:
            continue
        ln = measure.approximate_polygon(ln, tolerance=1.0)
        pts = []
        for r, c in ln:
            lat, lon = to_ll(r + r0, c + c0)
            lat += f["shift"][0]; lon += f["shift"][1]
            if f["shear"]:
                # a bulge: the coast pushed sideways by up to `amp` degrees between two latitudes
                la0, la1, amp = f["shear"]
                if la0 < lat < la1:
                    lon += float(amp * np.sin(np.pi * (lat - la0) / (la1 - la0)))
            pts.append([round(float(lat), 2), round(float(lon), 2)])
        out.append(pts)
    return out


def main():
    land = load_land()
    for mid, feats in MISSIONS.items():
        lst = []
        for f in feats:
            if f["kind"] == "charted":
                lines = trace(land, f)
                if not lines:
                    print("  (no coast)", mid, f["label"])
                    continue
            else:
                lines = f["lines"]
            lst.append({"kind": f["kind"], "label": f["label"], "note": f["note"],
                        "at": list(f["at"]) if f.get("at") else lines[0][0], "lines": lines})
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f"{mid}.json"
        path.write_text(json.dumps(lst, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        print(mid, len(lst), "features,", sum(len(l) for x in lst for l in x["lines"]), "points,", path.stat().st_size // 1024, "KB")
    write_free_sail()


# Free Sail's chart: blank, with the famous phantom lands and straits from the missions' rumours
FREE_RUMORS = [("columbus", "Antillia, Isle of the Seven Cities"), ("columbus", "St Brendan's Isle"),
               ("columbus", "Hy-Brasil"), ("cook", "Terra Australis Incognita"), ("cook", "Davis Land"),
               ("cook", "Cape Circumcision"), ("drake", "Strait of Anián")]


def write_free_sail():
    lst = []
    for mid, label in FREE_RUMORS:
        feats = json.loads((OUT / f"{mid}.json").read_text(encoding="utf-8"))
        lst += [f for f in feats if f["kind"] == "rumored" and f["label"] == label]
    (OUT / "free.json").write_text(json.dumps(lst, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print("free", len(lst), "rumours")


if __name__ == "__main__":
    main()
