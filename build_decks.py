"""Turn the deck CSVs into web/decks.js. Run again after editing a CSV.

The CSVs are only read, never changed. Only the languages listed below are used.
"""
import json
import re
import unicodedata
from itertools import permutations, product
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CONJ = "verbs/verbs_conjugations"
TENSE = "verbs/verbs_tense_conjugations"
PT = "z.portuguese"
FORMS = "yo, él/ella, nosotros"

def numbered(folder, name, count):
    """CSVs already cut into food1, food2...: the site joins them into one deck and splits it itself."""
    return [f"{folder}/{name}{i}.csv" for i in range(1, count + 1)]


# (language, group, [(deck name, csv path or list of paths, hint)])
DECKS = [
    ("Spanish", "Basics check", [("Basics", [f"basics_check/{f}.csv" for f in (
        "small", "verbs", "things", "people", "descriptions")], "")]),
    ("Spanish", "Phrases", [
        ("Common phrases", "phrases/common_phrases.csv", ""),
        ("Connecting words", "phrases/connecting_words.csv", ""),
        ("Expressions", "phrases/expressions_non_tener.csv", ""),
    ]),
    ("Spanish", "Ocio", [
        ("Leisure", "units/leisure.csv", ""),
        ("Ocio", "units/ocio.csv", ""),
    ]),
    ("Spanish", "Medical", [
        ("Body parts", "units/medical/medical_body_parts.csv", ""),
        ("Medical", "units/medical/medical.csv", ""),
    ]),
    ("Spanish", "Salud", [
        ("Food", numbered("units/salud/food", "food", 5), ""),
        ("Las drogas", numbered("units/salud/las_drogas", "las_drogas", 6), ""),
        ("Other", numbered("units/salud", "other", 2), ""),
    ]),
    ("Spanish", "Ambiente", [("Ambiente", numbered("units/ambiente", "ambiente", 4), "")]),
    ("Spanish", "Immigration", [("Immigration", numbered("units/immigration", "immigration", 3), "")]),
    ("Spanish", "Verb meanings", [
        ("All verbs", f"{TENSE}/verbs.csv", ""),
        ("Subjunctive triggers", "verbs/subjunctive.csv", ""),
        ("-car verbs", "verbs/cargarzar/car.csv", ""),
        ("-gar verbs", "verbs/cargarzar/gar.csv", ""),
        ("-zar verbs", "verbs/cargarzar/zar.csv", ""),
    ]),
    ("Spanish", "Verb tenses", [
        ("Regular forms", "verbs/verb_forms.csv", ""),
        *[(t.replace("_", " ").capitalize(), f"{TENSE}/{t}.csv", FORMS) for t in (
            "present", "preterite", "imperfect", "future", "conditional",
            "present_perfect", "past_perfect", "future_perfect", "conditional_perfect")],
        ("Tú commands", "exams/spanish_final/positive_irreg_tu_commands.csv", "tú command"),
    ]),
    ("Spanish", "Present tense by pattern", [
        (n, f"{CONJ}/{f}.csv", "present forms, then the meaning") for n, f in (
            ("Irregular yo", "irregular_yo_verbs"), ("Other irregulars", "other_irregular_present"),
            ("Like conocer", "conocer"), ("Like pensar", "pensar"), ("Like querer", "querar"),
            ("Like mostrar", "mostrar"), ("Like volver", "volver"), ("Like pedir", "pedir"),
            ("Like consentir", "consentir"), ("Like dormir", "dormir"),
            ("Consonant changes", "consonant_changing"))]),
    ("Spanish", "Exam review", [
        ("Question words", "exams/midterm/interrogatives.csv", ""),
        ("Comparisons", "exams/midterm/comparisons.csv", ""),
        ("Ordinals", "exams/spanish_final/ordinal.csv", ""),
        ("Culture", "exams/midterm/culture.csv", ""),
        ("Recycling paragraph", "exams/low_key_about_to_end_it.csv", ""),
    ]),
    ("Portuguese", "Essentials", [(n, f"{PT}/essentials/{f}.csv", "") for n, f in (
        ("Core words", "core"), ("Linking words", "connectors"), ("Everyday verbs", "verbs1"),
        ("More verbs", "verbs2"), ("Useful phrases", "phrases"), ("Numbers and time", "numbers"),
        ("Family and people", "family"), ("Food and drink", "food"), ("At home", "home"),
        ("City and travel", "city"), ("Describing words", "adjectives"), ("Common things", "things"),
        ("Work and money", "work"), ("Body and health", "body"), ("Nature and animals", "nature"))]),
    ("Portuguese", "Basics", [
        ("Greetings", f"{PT}/greetings_classroom.csv", ""),
        ("Question words", f"{PT}/question_words_sentence_starters.csv", ""),
        ("Personal info", f"{PT}/personal_info_pronouns_possessives.csv", ""),
        ("Time and numbers", f"{PT}/time_days_months_numbers.csv", ""),
    ]),
    ("Portuguese", "People", [
        ("People and places", f"{PT}/people_identify_places_languages.csv", ""),
        ("Appearance", f"{PT}/appearance_hair_body.csv", ""),
        ("Personality", f"{PT}/adjectives_characteristics_personality.csv", ""),
        ("Clothing", f"{PT}/clothing_accessories_style.csv", ""),
    ]),
    ("Portuguese", "Daily life", [
        ("Food and drink", f"{PT}/food_drink.csv", ""),
        ("Hobbies and routine", f"{PT}/hobbies_routine.csv", ""),
        ("School", f"{PT}/school_university_daily_life.csv", ""),
        ("Colors and shapes", f"{PT}/colors_shapes_positions_materials.csv", ""),
    ]),
    ("Portuguese", "Verbs", [
        ("Infinitives", f"{PT}/verbs_infinitive.csv", ""),
        ("Present, core verbs", f"{PT}/verb_conjugations_present_core.csv", ""),
        ("Present, regular", f"{PT}/verb_conjugation_present_regular_patterns.csv", ""),
    ]),
    ("Korean", "Korean basics", [(n, f"korean/{f}.csv", "") for n, f in (
        ("First phrases", "first_phrases"), ("First words", "first_words"), ("Numbers", "numbers"),
        ("People", "people"), ("Food and drink", "food"), ("Places and things", "places_things"),
        ("Time and questions", "time_place"), ("Verbs", "verbs"))]),
]

# Decks where the question is the foreign word, so that side is read aloud. Elsewhere it's the answer.
SAY_QUESTION = ("Connecting words", "Verb meanings", "Present tense by pattern", "Korean basics")

# Answers whose meanings are only separated by spaces in the CSV.
SPLIT = """
los ratos libres|el tiempo libre
el pasatiempo|la afición|la diversión
pasarlo bien|pasarlo chévere
gozar|disfrutar de
el hastío|el fastidio|el aburrimiento
fastidoso|pesado
los aficionados|los fanáticos
el celular|el móvil
el vínculo|el enlace
el ordenador|la computadora
ir de viaje|hacer un viaje
acampar|hacer camping|ir de camping
practicar el senderismo|dar una caminata
la selva|el bosque tropical|el bosque lluvioso
broncearse|tomar el sol
bucear con tubo en el mar|hacer esnórquel
el baloncesto|el básquetbol
herir|lastimar|dañar|perjudicar
to ask|request
to permit|allow|let
to wish|want
"""
SPLIT = {" ".join(s.split("|")): s.split("|") for s in SPLIT.strip().splitlines()}

# Mistakes in the CSVs, corrected for the site only: (question, answer) -> same.
FIXES = {
    ("to tell", "count,contar"): ("to tell, count", "contar"),
    ("to watch", "to watch (ver)"): ("to watch (v)", "ver"),
    ("i", "i (eu)"): ("i", "eu"),
    ("haver", "he ha hemos"): ("haber", "he ha hemos"),
    ("boring f p", "fastidoso pesado"): ("boring f p", "fastidioso|pesado"),
    ("soprender", "to suprise"): ("sorprender", "to surprise"),
}
WORD_FIXES = {"haver": "haber", "ovedecer": "obedecer", "querar": "querer", "checmical": "chemical"}


def read(path):
    for line in unicodedata.normalize("NFC", (ROOT / path).read_text(encoding="utf-8-sig")).splitlines():
        if "," not in line:
            continue
        q, a = (s.strip() for s in line.split(",", 1))
        q, a = FIXES.get((q, a), (q, a))
        if a.startswith('"Las Naciones Unidas'):
            q = "Recite the recycling paragraph (Las Naciones Unidas...)"
        q = " ".join(WORD_FIXES.get(w, w) for w in q.split())
        if q and a:
            yield q, a.strip('"')


def parens(s):
    """Text in parentheses is optional: 'dar(le)' -> dar, darle; 'harto(a)' -> harto, harta."""
    if "(" not in s:
        return [s]
    if re.search(r"o ?\(a\)", s):
        return [re.sub(r"o ?\(a\)", end, s) for end in ("o", "a", "o a", "oa")]
    return [re.sub(r"\s*\([^)]*\)", "", s).strip(), s.replace("(", "").replace(")", "")]


def slashes(s):
    """'cheio/cheia' and 'feio/a' need every form, in any order."""
    options, most = [], 1
    for word in s.split():
        forms = word.split("/")
        if len(forms) == 1:
            options.append([word])
            continue
        most = max(most, len(forms))
        full = [forms[0]] + [forms[0][:-len(f)] + f if len(f) <= 2 < len(forms[0]) else f for f in forms[1:]]
        options.append([" ".join(p) for p in permutations(full)] + [" ".join(forms)])
    return [" ".join(p) for p in product(*options)], most


def card(q, a):
    """[question, answer shown, accepted answers, how many are needed]"""
    if "|" in a:
        parts = a.split("|")
    elif a in SPLIT:
        parts = SPLIT[a]
    elif " or " in a:
        parts = a.split(" or ")
    else:
        parts = [p.strip() for p in a.split(";")]
    if len(parts) == 1:
        accepted, need = [], 1
        for v in parens(a):
            forms, n = slashes(v)
            accepted += forms
            need = max(need, n)
        return [q, a, sorted(set(accepted)), need]
    spellings = []
    for p in parts:
        both = parens(p.strip())
        if parts[0].startswith("to "):
            both += [b[3:] for b in both if b.startswith("to ")] + ["to " + b for b in both if not b.startswith("to ")]
        spellings.append(both)
    accepted = {" ".join(c) for order in permutations(spellings) for c in product(*order)}
    return [q, " / ".join(p.strip() for p in parts), sorted(accepted), len(parts)]


def noted(q, a):
    """'물 [mul]' is asked as 물; the bracketed part is how to say it, shown with the answer."""
    m = re.fullmatch(r"(.+?) \[(.+)\]", q)
    return card(m[1], a) + [m[2]] if m else card(q, a)


def main():
    out = []
    for lang, group, decks in DECKS:
        for name, path, hint in decks:
            paths = [path] if isinstance(path, str) else path
            cards = []
            for c in (noted(q, a) for p in paths for q, a in read(p)):
                if c not in cards:
                    cards.append(c)
            assert cards, path
            out.append({"id": paths[0][:-4], "lang": lang, "group": group, "name": name, "hint": hint,
                        "say": 0 if name in SAY_QUESTION or group in SAY_QUESTION else 1, "cards": cards})
    (HERE / "decks.js").write_text(
        "// Made by build_decks.py from the CSVs. Don't edit by hand.\nwindow.DECKS = "
        + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"{len(out)} decks, {sum(len(d['cards']) for d in out)} cards")


if __name__ == "__main__":
    main()
