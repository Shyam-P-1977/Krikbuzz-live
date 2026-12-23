export const unknownClaim = {
  status: "unverifiable",
  summary: "Opinion/banter or data not present in stored match records.",
};

function receipt(ok, summary) {
  return { status: ok ? "verified" : "inaccurate", summary };
}
function normal(text) {
  return text
    .toLowerCase()
    .replace(/[,:=!?]+/g, " ")
    .replace(/\.+$/, "")
    .trim()
    .replace(/\s+/g, " ");
}

// Resolve a full name first. A surname shared by two batters is ambiguous.
function named(list, q) {
  const mentions = (name) => (" " + q + " ").includes(" " + normal(name) + " ");
  const exact = list.filter((p) => mentions(p.name));
  return exact.length
    ? exact
    : list.filter((p) =>
        p.name.split(" ").some((n) => n.length > 2 && mentions(n)),
      );
}

function batterClaim(q, batter, stats) {
  const { name, runs, balls, fours, sixes } = batter;
  const summary = name + " has " + runs + " runs off " + balls + " balls.";
  if (/\b(top scorer|highest scorer|leading scorer|most runs)\b/.test(q)) {
    const leaders = stats.topScorers;
    const claimed = q.match(/\d+/)?.[0];
    return receipt(
      leaders.includes(batter) &&
        (!claimed || Number(claimed) === runs) &&
        !(leaders.length > 1 && /\b(sole|only)\b/.test(q)),
      (leaders.length === 1 ? "Top scorer" : "Tied for top scorer") +
        " — " +
        leaders.map((b) => b.name).join(" and ") +
        " with " +
        leaders[0].runs +
        " runs.",
    );
  }
  const rate =
    q.match(/(?:sr|strike[ -]?rate)(?: is| of| at)? (\d+(?:\.\d+)?)/) ||
    q.match(/(\d+(?:\.\d+)?) (?:sr|strike[ -]?rate)/);
  if (rate && balls) {
    const sr = (runs * 100) / balls;
    const places = Math.min(2, rate[1].split(".")[1]?.length ?? 0);
    return receipt(
      Number(rate[1]) === Number(sr.toFixed(places)),
      name +
        " has a strike rate of " +
        sr.toFixed(2) +
        " (" +
        runs +
        " off " +
        balls +
        ").",
    );
  }
  const boundaries = q.match(/\b(\d+) (six(?:es)?|fours?|boundar(?:y|ies))\b/);
  if (boundaries) {
    const actual = boundaries[2].startsWith("six")
      ? sixes
      : boundaries[2].startsWith("four")
        ? fours
        : fours + sixes;
    return receipt(
      actual === Number(boundaries[1]),
      name + " has " + fours + " fours and " + sixes + " sixes.",
    );
  }
  const count = q.match(
    /(?:^| )(\d+)(?: runs?)?(?: (?:off|from|in) (\d+)(?: balls?)?)?$/,
  );
  if (
    count &&
    !/\b(wickets?|extras?|overs?|target|need|balls left)\b/.test(q)
  ) {
    return receipt(
      runs === Number(count[1]) &&
        (count[2] === undefined || balls === Number(count[2])),
      summary,
    );
  }
  return null;
}

export function checkClaim(match, stats, text) {
  const q = normal(text);
  if (
    !stats.latestBall ||
    text.includes("?") ||
    /\b(will|might|could|would|maybe|coming|hope|think|not|never|more than|less than|at least|tomorrow|prediction|next)\b/.test(
      q,
    )
  )
    return unknownClaim;
  // Only certify one assertion. In particular, don't check just the first
  // true number in a mixed claim, or silently ignore a negation.
  if (
    /\b(and|but|or|isn't|hasn't|without|less|overseas|yesterday|possibly|probably|career|season|ever|ago)\b|[<>+;]/.test(
      q,
    )
  )
    return unknownClaim;
  const first = stats.innings1,
    second = stats.innings2;
  const limit = (match.maxOvers ?? 5) * 6;
  const chasing =
    stats.latestBall.innings === 2 ||
    first.legalBalls >= limit ||
    first.wickets >= (match.maxWickets ?? 10);
  const active = chasing ? 2 : 1;
  const indicated = q.match(/innings (\d+)/);
  if (indicated && ![1, 2].includes(Number(indicated[1]))) return unknownClaim;
  const team = [match.teamA, match.teamB].find(
    (t) =>
      t &&
      [t.name, t.shortName, t.name?.split(" ")[0]].some(
        (name) => name && (" " + q + " ").includes(" " + normal(name) + " "),
      ),
  );
  const teamInn = team
    ? stats.allBatters.find((p) => p.team === team.shortName)?.innings
    : null;
  if (team && !teamInn && !(chasing && stats.latestBall.innings === 1))
    return unknownClaim;
  if (teamInn && indicated && +indicated[1] !== teamInn) return unknownClaim;
  const scope = Number(indicated?.[1]) || teamInn;
  const which = scope || active;
  const inn = stats["innings" + which];
  const label = team?.shortName || "Innings " + which;
  const claim = q.replace(/\binnings [12]\b/g, "").trim();
  if (which === 2 && !chasing) return unknownClaim;

  const last = /\b(last|previous) (?:completed )?over\b/.test(claim);
  const over =
    claim.match(/\bover ?(\d+)\b/) ||
    claim.match(/\b(\d+)(?:st|nd|rd|th) over\b/);
  if (last || over) {
    if (
      named(stats.allBatters, claim).length ||
      /\b(extras?|balls?|wides?|target|needs?|boundaries)\b/.test(claim)
    )
      return unknownClaim;
    const candidates = stats.allOvers.filter(
      (o) => o.over === Number(over?.[1]) && (!scope || o.innings === scope),
    );
    const o = last
      ? stats.lastCompletedOver
      : candidates.find((o) => o.innings === which) || candidates[0];
    const count = claim
      .replace(last ? /\b(last|previous) (?:completed )?over\b/ : over[0], "")
      .match(/\d+/g);
    if (!o || (scope && scope !== o.innings) || count?.length !== 1)
      return unknownClaim;
    const field = /wicket/.test(claim)
      ? "wickets"
      : /six/.test(claim)
        ? "sixes"
        : /four/.test(claim)
          ? "fours"
          : "runs";
    return receipt(
      o[field] === +count[0],
      "Innings " +
        o.innings +
        ", Over " +
        o.over +
        " — " +
        o[field] +
        " " +
        field +
        (o.completed ? "." : " so far."),
    );
  }

  const players = named(stats.allBatters, claim);
  if (
    players.length > 1 ||
    (scope && players.length && players[0].innings !== scope)
  )
    return unknownClaim;
  const numbers = claim.match(/\d+(?:\.\d+)?/g) || [];
  if (
    numbers.length > 1 &&
    !/\d+\s*(?:\/|-|for|(?:runs? )?(?:from|off|in))\s*\d+/.test(claim)
  )
    return unknownClaim;
  if (numbers.length > 2) return unknownClaim;
  if (players.length === 1 && !/wickets?/.test(claim))
    return batterClaim(claim, players[0], stats);
  const need =
    claim.match(
      /\b(?:needs?|require[sd]?) (\d+)(?: runs?)?(?: (?:off|from|in) (\d+)(?: balls?)?)?$/,
    ) ||
    claim.match(
      /(\d+)(?: runs?)? (?:needed|required)(?: (?:off|from|in) (\d+)(?: balls?)?)?$/,
    );
  const target = claim.match(/\btarget (?:is |of )?(\d+)$/);
  if (need || target) {
    if (!chasing || which !== 2) return unknownClaim;
    const runs = Math.max(0, first.totalRuns + 1 - second.totalRuns);
    const left = Math.max(0, limit - second.legalBalls);
    return receipt(
      target
        ? Number(target[1]) === first.totalRuns + 1
        : Number(need[1]) === runs && (!need[2] || Number(need[2]) === left),
      "Target " +
        (first.totalRuns + 1) +
        " · " +
        runs +
        " needed from " +
        left +
        " balls.",
    );
  }
  const score = claim.match(/\b(\d+)\s*(?:\/|-| for )\s*(\d+)$/);
  if (
    score ||
    (/\bscore\b/.test(claim) && /\d+$/.test(claim)) ||
    (team && / \d+( runs?)?$/.test(claim))
  ) {
    return receipt(
      score
        ? +score[1] === inn.totalRuns && +score[2] === inn.wickets
        : +claim.match(/\d+/)[0] === inn.totalRuns,
      label +
        " scored " +
        inn.totalRuns +
        "/" +
        inn.wickets +
        " in " +
        inn.overs +
        " overs.",
    );
  }
  const counted = claim.match(
    /\b(\d+) (wickets?|extras?|wides?|no[ -]?balls?|fours?|six(?:es)?|boundar(?:y|ies))\b/,
  );
  const labeled = claim.match(
    /\b(wickets?|extras?|wides?|no[ -]?balls?|fours?|six(?:es)?|boundar(?:y|ies)) (?:are |is )?(\d+)$/,
  );
  if (counted || labeled) {
    const value = counted?.[1] ?? labeled[2],
      kind = counted?.[2] ?? labeled[1];
    if (kind.startsWith("wicket")) {
      const bowlers = named(stats.allBowlers, claim);
      if (bowlers.length === 1) {
        const bowler = bowlers[0];
        return receipt(
          +value === bowler.wickets,
          bowler.name + " has taken " + bowler.wickets + " wickets.",
        );
      }
      if (/\b(took|taken)\b/.test(claim) || players.length) return unknownClaim;
      const total = /in (the )?(match|game)|in total/.test(claim);
      const wickets = total ? first.wickets + second.wickets : inn.wickets;
      return receipt(
        +value === wickets,
        (total ? "Match" : label) + " · " + wickets + " wickets lost.",
      );
    }
    const scopeLabel = scope ? label : "Match";
    if (/^extra|^wide|^no/.test(kind)) {
      const key = kind.startsWith("extra")
        ? "total"
        : kind.startsWith("wide")
          ? "wides"
          : "noBalls";
      const n = scope
        ? inn.extras[key]
        : first.extras[key] + second.extras[key];
      return receipt(
        +value === n,
        scopeLabel +
          " · " +
          n +
          " " +
          { total: "extras", wides: "wides", noBalls: "no-ball extras" }[key] +
          ".",
      );
    }
    if (
      !team &&
      /\b(hit|scored|made|has|smashed)\b/.test(claim) &&
      !/\b(match|game|there)\b/.test(claim)
    )
      return unknownClaim;
    const batters = scope ? inn.batters : stats.allBatters;
    const n = batters.reduce(
      (sum, b) =>
        sum +
        (kind.startsWith("four")
          ? b.fours
          : kind.startsWith("six")
            ? b.sixes
            : b.sixes + b.fours),
      0,
    );
    return receipt(+value === n, scopeLabel + " · " + n + " " + kind + ".");
  }
  if (
    !/\d/.test(claim) ||
    !/\b(runs?|batting|boundaries|scored|wickets?|extras?|sixes|fours|score|total|overs?)\b/.test(
      claim,
    )
  )
    return unknownClaim;
  return null;
}

// For phrasing outside the deterministic grammar the model can only return
// an existing receipt, with points of comparison calculated locally.
export function receiptOptions(stats, text) {
  const numbers = normal(text).match(/\d+/g);
  if (numbers?.length !== 1) return [];
  const n = Number(numbers[0]);
  const players = named(stats.allBatters, normal(text));
  if (players.length)
    return players.map((b) =>
      receipt(
        n === b.runs,
        b.name + " has " + b.runs + " runs off " + b.balls + " balls.",
      ),
    );
  const current = stats["innings" + stats.latestBall.innings];
  return [
    receipt(
      n === current.totalRuns,
      "The batting team has " + current.totalRuns + " runs.",
    ),
    receipt(
      n === current.wickets,
      "The batting team has lost " + current.wickets + " wickets.",
    ),
    receipt(
      n === current.extras.total,
      "This innings has " + current.extras.total + " extras.",
    ),
  ];
}
