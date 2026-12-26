import { createContext, useContext } from "react";
import {
  ArrowRight,
  Bookmark,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { useCricket } from "../useCricket.js";
import { age } from "../data/cricket.js";
import { teams, prettyDate, result, stage } from "../data/archive.js";
import ind from "flag-icons/flags/4x3/in.svg";
import au from "flag-icons/flags/4x3/au.svg";
import eng from "flag-icons/flags/4x3/gb-eng.svg";
import nz from "flag-icons/flags/4x3/nz.svg";
import sa from "flag-icons/flags/4x3/za.svg";
import pk from "flag-icons/flags/4x3/pk.svg";
import sl from "flag-icons/flags/4x3/lk.svg";
import ban from "flag-icons/flags/4x3/bd.svg";
import zim from "flag-icons/flags/4x3/zw.svg";
import afg from "flag-icons/flags/4x3/af.svg";
import ire from "flag-icons/flags/4x3/ie.svg";
import nep from "flag-icons/flags/4x3/np.svg";

const flags = {
  IND: ind,
  AUS: au,
  ENG: eng,
  NZ: nz,
  SA: sa,
  PAK: pk,
  SL: sl,
  BAN: ban,
  ZIM: zim,
  AFG: afg,
  IRE: ire,
  NEP: nep,
};
export const Stadium = createContext(null);
export const Library = createContext(null);

export function Flag({ code }) {
  const flag = flags[code.split("-")[0]];
  if (flag) return <img className="flag" src={flag} alt="" />;
  if (code === "WI")
    return (
      <span className="flag wi" aria-hidden>
        WI
      </span>
    );
  if (!["MUM", "BLR"].includes(code))
    return (
      <span className="flag initials" aria-hidden>
        {code.slice(0, 3)}
      </span>
    );
  const mum = code === "MUM";
  return (
    <svg className="crest" viewBox="0 0 32 32" aria-hidden="true">
      <path
        fill={mum ? "#1659bb" : "#bd212f"}
        d="M2 4L16 1l14 3-2 15-12 12L4 19Z"
      />
      <path fill={mum ? "#052879" : "#671526"} d="M16 4l11 2-2 12-9 10Z" />
      <path
        d="M5 6l11-2 11 2-2 12-9 9-9-9Z"
        fill="none"
        stroke="#fdd171"
        strokeWidth="1.4"
      />
      {mum ? (
        <path fill="white" d="M9 18l2-10 5 5 5-5 2 10-3 1-1-5-3 3-3-3-1 5Z" />
      ) : (
        <path fill="#fdd171" d="M17 6l-8 11h6l-2 8 10-13h-6l4-6Z" />
      )}
    </svg>
  );
}

export function Brand() {
  return (
    <a className="brand" aria-label="Krikbuzz home" href="#/">
      krikbuzz
      <svg viewBox="0 0 64 18" aria-hidden="true">
        <path d="M1 16Q22 -5 53 6Q28 3 1 16" fill="#ffc936" />
        <circle cx="58" cy="7" r="4.5" fill="#ffda55" />
      </svg>
    </a>
  );
}

export function SaveButton({ id }) {
  const { saved, toggle } = useContext(Library);
  const active = saved.includes(id);
  return (
    <button
      className="round save"
      aria-label={active ? "Remove bookmark" : "Save story"}
      aria-pressed={active}
      onClick={() => toggle(id)}
    >
      <Bookmark size={18} fill={active ? "currentColor" : "none"} />
    </button>
  );
}

export function SeeAll({ href, children = "View all" }) {
  return (
    <a className="see-all" href={href}>
      {children}
      <ArrowRight size={16} />
    </a>
  );
}
export function Score({ inn }) {
  if (!inn) return null;
  return (
    <span className="figures">
      <strong>
        {inn.previous?.length > 0 && inn.previous.join(" & ") + " & "}
        {inn.totalRuns}
        {inn.wickets < 10 ? "/" + inn.wickets : ""}
      </strong>
      {inn.overs != null && <small>({inn.overs})</small>}
    </span>
  );
}

export function matchNote(m) {
  if (m.status === "completed") return m.resultText;
  if (m.status === "paused") return "Simulation paused";
  if (m.chase)
    return (
      m.innings2.battingTeamShort +
      " need " +
      m.chase.runsNeeded +
      " from " +
      m.chase.ballsRemaining +
      " balls"
    );
  return (
    m.innings1.battingTeamName.split(" ")[0] +
    " batting  •  CRR " +
    m.innings1.runRate
  );
}

export function MatchCard({ game }) {
  const { match, wsStatus } = useContext(Stadium);
  const demo = !game;
  const scheduled = game?.phase === "upcoming";
  const status = demo
    ? wsStatus !== "connected"
      ? "offline"
      : match?.status === "completed"
        ? "result"
        : match?.status === "paused"
          ? "paused"
          : "live"
    : game.phase || "result";
  const head = demo
    ? "T5 League • Simulation"
    : stage(game) + " • " + game.city;
  const codes = demo
    ? match
      ? [match.innings1.battingTeamShort, match.innings2.battingTeamShort]
      : ["MUM", "BLR"]
    : game.teams;
  const scores = demo
    ? [match?.innings1, match?.innings === 2 ? match.innings2 : null]
    : game.scores;
  const note = demo
    ? match
      ? matchNote(match)
      : "Open the match centre"
    : status === "pending"
      ? "Awaiting update"
      : scheduled
        ? prettyDate(game.date) + ", " + game.time
        : result(game);
  return (
    <a
      className={"score-tile panel " + status}
      href={"#/match/" + (game?.id || "demo")}
    >
      <div className="tile-top">
        <span>{head}</span>
        <span className={"status " + status}>{status}</span>
      </div>
      <div className="tile-body">
        {codes.map((code, i) => (
          <div className="team-line" key={i}>
            <Flag code={code} />
            <b>
              {demo
                ? teams[code].split(" ")[0]
                : game.names?.[i] || teams[code] || code}
            </b>
            {demo && match?.innings === i + 1 && status === "live" && (
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-label="Batting"
              >
                <path d="M1 12L9 4l3 3-8 8H1zm10-8 4-4 1 1-4 4z" />
              </svg>
            )}
            {scores?.[i] ? (
              <Score inn={scores[i]} />
            ) : (
              demo && <small>{i ? "Yet to bat" : "–"}</small>
            )}
          </div>
        ))}
      </div>
      <div className="tile-foot">
        <span>{note}</span>
        <ChevronRight size={15} />
      </div>
    </a>
  );
}

export function Empty({ children }) {
  return <div className="panel empty">{children}</div>;
}

export function Filters({ items, value, onChange, label }) {
  return (
    <div className="filters" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item}
          aria-pressed={item === value}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export function StoryImage({ story, hero = false }) {
  const fallback = "/images/" + story.image + ".webp";
  return (
    <img
      src={story.thumbnail || fallback}
      alt=""
      referrerPolicy="no-referrer"
      fetchPriority={hero ? "high" : "auto"}
      loading={hero ? "eager" : "lazy"}
      onError={(event) => {
        if (event.currentTarget.getAttribute("src") !== fallback)
          event.currentTarget.src = fallback;
      }}
    />
  );
}

export function StoryRow({ story, full = false }) {
  return (
    <div className={"story-row" + (full ? " full" : "")}>
      <a
        className="story-open"
        href={story.publisher ? story.source : "#/news/" + story.id}
        target={story.publisher ? "_blank" : undefined}
        rel="noreferrer"
      >
        <StoryImage story={story} />
        <div>
          <h3>{story.title}</h3>
          <p className="meta">
            <span>{story.publisher || story.category}</span> ·{" "}
            {story.published ? age(story.published) : prettyDate(story.date)}
            {story.publisher && <ExternalLink size={12} />}
          </p>
          {full && story.paragraphs && <p>{story.paragraphs[0]}</p>}
        </div>
      </a>
      {story.publisher && full && <SaveButton id={story.id} />}
    </div>
  );
}

export function FeedStatus({ type = "scores" }) {
  const { refresh, [type]: feed } = useCricket();
  const updated = feed.response?.updated;
  const stale =
    feed.error ||
    (updated && Date.now() - updated > (type === "scores" ? 180000 : 1200000));
  return (
    <button
      className={"feed-status" + (stale ? " stale" : "")}
      onClick={refresh}
      aria-label="Refresh cricket updates"
      title="Refresh scores and news"
    >
      <RefreshCw size={14} />
      {stale
        ? updated
          ? "Last update · " + age(updated)
          : "Feed unavailable · Retry"
        : updated
          ? "Updated " +
            new Date(updated).toLocaleTimeString("en-GB", {
              timeZone: "Asia/Kolkata",
              hour: "2-digit",
              minute: "2-digit",
            }) +
            " IST"
          : "Updating…"}
    </button>
  );
}
