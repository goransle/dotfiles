"""Prepare rotated option orders and tally complete ranked ballots."""
import argparse
import json
from pathlib import Path


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def identifiers(values, label):
    if not isinstance(values, list) or not values:
        raise ValueError(f"{label} must be a nonempty list")
    if not all(isinstance(value, str) and value.strip() for value in values):
        raise ValueError(f"{label} must contain nonempty string IDs")
    if len(set(values)) != len(values):
        raise ValueError(f"{label} contains duplicate IDs")
    return values


def tally(ideas, voters, ballots):
    if not isinstance(ballots, list):
        raise ValueError("ballots must be a list")
    scores = dict.fromkeys(ideas, 0)
    first = dict.fromkeys(ideas, 0)
    top_two = dict.fromkeys(ideas, 0)
    received = set()
    for ballot in ballots:
        if not isinstance(ballot, dict):
            raise ValueError("each ballot must have a voter and ranking")
        voter = ballot.get("voter")
        if voter not in voters:
            raise ValueError(f"unknown voter: {voter}")
        if voter in received:
            raise ValueError(f"duplicate ballot: {voter}")
        ranking = identifiers(ballot.get("ranking"), f"{voter} ranking")
        if set(ranking) != set(ideas):
            raise ValueError(f"{voter} must rank every declared idea exactly once")
        received.add(voter)
        first[ranking[0]] += 1
        for idea in ranking[:2]:
            top_two[idea] += 1
        for index, idea in enumerate(ranking):
            scores[idea] += len(ideas) - index
    missing = [voter for voter in voters if voter not in received]
    if missing:
        raise ValueError("missing ballots: " + ", ".join(missing))

    rows = []
    previous = None
    for position, idea in enumerate(sorted(ideas, key=scores.get, reverse=True), 1):
        if scores[idea] != previous:
            rank = position
        previous = scores[idea]
        rows.append(dict(rank=rank, id=idea, idea=ideas[idea], points=scores[idea],
                         first=first[idea], top_two=top_two[idea]))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("order", "tally"))
    parser.add_argument("poll", type=Path)
    args = parser.parse_args()
    try:
        poll = json.loads(args.poll.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        if not isinstance(poll, dict) or not isinstance(poll.get("ideas"), dict):
            raise ValueError("ideas must map IDs to descriptions")
        ideas = poll["ideas"]
        ids = identifiers(list(ideas), "ideas")
        if not all(isinstance(text, str) and text.strip() for text in ideas.values()):
            raise ValueError("idea descriptions must be nonempty strings")
        voters = identifiers(poll.get("voters"), "voters")
        if args.mode == "order":
            result = {}
            for index, voter in enumerate(voters):
                offset = index % len(ids)
                result[voter] = ids[offset:] + ids[:offset]
        else:
            result = tally(ideas, voters, poll.get("ballots"))
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (OSError, ValueError) as error:
        parser.exit(2, f"Invalid poll: {error}\n")


if __name__ == "__main__":
    main()
