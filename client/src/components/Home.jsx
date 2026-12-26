import { useRef, useState, useContext } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crosshair,
  MessageCircle,
  Play,
  Radio,
  Sparkles,
  Zap,
} from "lucide-react";
import { prettyDate, stage, title } from "../data/archive.js";
import { useCricket } from "../useCricket.js";
import {
  FeedStatus,
  MatchCard,
  SaveButton,
  SeeAll,
  Stadium,
  StoryImage,
  StoryRow,
} from "./Common.jsx";
import { SeriesSpotlight } from "./Coverage.jsx";
const replays = [
  ["1539434", "nz"],
  ["1550719", "pak"],
  ["1529233", "wi"],
  ["1528709", "aus"],
  ["1415755", "sa"],
  ["1529236", "ball"],
];

function Scroller({ children, name, href, cards, icon, updates }) {
  const ref = useRef(null);
  function scroll(dir) {
    const rail = ref.current;
    if (!rail.children[1]) return;
    const step = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
    const max = rail.scrollWidth - rail.clientWidth;
    const left =
      dir === -1 && rail.scrollLeft < 2
        ? max
        : dir === 1 && rail.scrollLeft >= max - 2
          ? 0
          : rail.scrollLeft + step * dir;
    rail.scrollTo({ left, behavior: "smooth" });
  }
  return (
    <section className="shelf" aria-label={name}>
      <div className="section-head">
        <h2>
          {icon}
          {name}
          {updates && <FeedStatus />}
        </h2>
        <div className="shelf-buttons">
          <SeeAll href={href} />
          {[-1, 1].map((n) => (
            <button
              className="round"
              key={n}
              onClick={() => scroll(n)}
              aria-label={(n === -1 ? "Previous " : "Next ") + name}
            >
              {n === -1 ? (
                <ChevronLeft size={18} />
              ) : (
                <ChevronRight size={18} />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="rail" ref={ref} style={{ "--count": cards }}>
        {children}
      </div>
    </section>
  );
}

function Hero() {
  const { stories, byId } = useCricket();
  const lead = stories.find((s) => s.id === "cuttack-series-win");
  const highlights =
    Date.now() < +byId.pune.start && byId.pune.phase === "upcoming"
      ? [lead, ...stories.filter((s) => s !== lead).slice(0, 3)]
      : stories.slice(0, 4);
  const [index, setIndex] = useState(0);
  const start = useRef(0);
  const story = highlights[index];
  const change = (dir) =>
    setIndex((i) => (i + dir + highlights.length) % highlights.length);
  return (
    <section
      className="hero"
      aria-label="Top stories"
      onTouchStart={(e) => (start.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = start.current - e.changedTouches[0].clientX;
        if (Math.abs(dx) > 50) change(Math.sign(dx));
      }}
    >
      <a
        key={story.id}
        className="hero-link"
        href={story.publisher ? story.source : "#/news/" + story.id}
        target={story.publisher ? "_blank" : undefined}
        rel="noreferrer"
      >
        <StoryImage story={story} hero />
        <div className="hero-copy">
          <span className="hero-tag">{story.publisher || story.category}</span>
          <h1>{story.title}</h1>
          <p>
            <Clock3 size={15} />
            {prettyDate(story.date, true)}
            <span>•</span>
            {byId[story.match]?.series ||
              (story.publisher ? "Read full story ↗" : "Krikbuzz")}
          </p>
        </div>
      </a>
      <SaveButton id={story.id} />
      <div className="dots">
        {highlights.map((s, i) => (
          <button
            key={s.id}
            aria-label={"Show story " + (i + 1)}
            aria-pressed={index === i}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
      <div className="hero-arrows">
        <button
          className="round"
          aria-label="Previous story"
          onClick={() => change(-1)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          className="round"
          aria-label="Next story"
          onClick={() => change(1)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
    </section>
  );
}

export function FanZone() {
  const { match } = useContext(Stadium);
  const options = [
    ["predict", Crosshair, "Predict the next over"],
    ["chat", MessageCircle, "Join fan chat"],
    ["ask", Sparkles, "Ask the match"],
  ];
  return (
    <section className="panel fan-zone">
      <h2>
        <Zap size={21} fill="currentColor" />
        Fan Zone
      </h2>
      <p>{match?.title || "Mumbai Mavericks vs Bengaluru Strikers"}</p>
      {options.map(([id, Icon, name]) => (
        <a href={"#/match/demo/" + id} key={id}>
          <Icon size={18} />
          {name}
          <ChevronRight size={16} />
        </a>
      ))}
    </section>
  );
}

export default function Home() {
  const { byId, live, results, schedule, stories, series } = useCricket();
  const tour = ["rajkot", "cuttack", "pune"].map((id) => byId[id]);
  const spotlight = Date.now() < +byId.pune.start + 3 * 86400000;
  const featured = [
    ...new Set([
      ...live,
      ...(spotlight ? [...tour].reverse() : []),
      ...schedule
        .filter((g) => g.teams.includes("IND") || g.teams.includes("IND-W"))
        .slice(0, 2),
      ...schedule.slice(0, 4),
      ...results.slice(0, 4),
    ]),
  ];
  return (
    <>
      <Scroller
        key={featured[0]?.id}
        name="Featured Matches"
        icon={<Radio className="accent" size={23} />}
        href="#/scores"
        cards={4}
        updates
      >
        {featured.map((game) => (
          <MatchCard key={game.id} game={game} />
        ))}
      </Scroller>
      <div className="home-grid">
        <Hero />
        <section className="panel latest headlines">
          <div className="section-head">
            <h2>Latest News</h2>
            <SeeAll href="#/news" />
          </div>
          {stories.slice(0, 4).map((s) => (
            <StoryRow key={s.id} story={s} />
          ))}
        </section>
      </div>
      {spotlight && (
        <SeriesSpotlight matches={tour} series={byId.pune.series} />
      )}
      <div className="home-grid more">
        <div className="stack">
          <Scroller name="Match Replays" href="#/scores/results" cards={3}>
            {replays.map(([id, image]) => (
              <a
                className="replay-tile panel"
                href={"#/match/" + id + "/replay"}
                key={id}
              >
                <div>
                  <img src={"/images/" + image + ".webp"} alt="" />
                  <span>
                    <Play size={15} fill="white" />
                  </span>
                </div>
                <h3>{title(byId[id])}</h3>
                <p className="meta">
                  {stage(byId[id])} · {prettyDate(byId[id].date, true)}
                </p>
              </a>
            ))}
          </Scroller>
          <section className="panel latest">
            <div className="section-head">
              <h2>More Stories</h2>
              <SeeAll href="#/news" />
            </div>
            {stories.slice(4, 8).map((s) => (
              <StoryRow key={s.id} story={s} full />
            ))}
          </section>
        </div>
        <div className="stack">
          <FanZone />
          <section className="panel latest">
            <div className="section-head">
              <h2>Featured Series</h2>
            </div>
            {series.slice(0, 6).map((name) => (
              <a
                key={name}
                href={"#/series/" + encodeURIComponent(name)}
                className="series-row"
              >
                {name}
                <ArrowRight size={16} />
              </a>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
