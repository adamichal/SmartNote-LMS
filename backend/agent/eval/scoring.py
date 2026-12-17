"""The quiz metric, shared by run_eval.py (new runs) and rescore.py (saved runs)."""


def score_quiz(section_ids: list[str], acceptable_lectures: list[str], wanted: int) -> dict:
    """Score one quiz from the sections its questions cite.

    `acceptable_lectures` holds lecture-number prefixes such as ["07_", "08_"]:
    every lecture that teaches the topic, since some topics span more than one.
    An empty list means the notes don't cover the topic, so the only right
    result is no questions at all.
    """
    if not acceptable_lectures:
        return {"on_topic": 0, "passed": not section_ids}
    on_topic = sum(s.startswith(tuple(acceptable_lectures)) for s in section_ids)
    return {"on_topic": on_topic, "passed": len(section_ids) == wanted == on_topic}
