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
import { byId, prettyDate, stage, title } from "../data/archive.js";
import { stories } from "../data/stories.js";
import { MatchCard, SaveButton, SeeAll, Stadium, StoryRow } from "./Common.jsx";

const featured = [
  null,
  "1529237",
  "melbourne",
  "1525667",
  "rajkot",
  "1543894",
  "1528710",
  "cuttack",
];
const highlights = [stories[0], stories[1], stories[3], stories[4]];
const replays = [
  ["1539434", "nz"],
  ["1550719", "pak"],
  ["1529233", "wi"],
  ["1528709", "aus"],
  ["1415755", "sa"],
  ["1529236", "ball"],
];

function Scroller({ children, name, href, cards, icon }) {
  const ref = useRef(null);
  function scroll(dir) {
    const rail = ref.current;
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
      <a key={story.id} className="hero-link" href={"#/news/" + story.id}>
        <img
          src={"/images/" + story.image + ".webp"}
          alt=""
          fetchPriority="high"
        />
        <div className="hero-copy">
          <span className="hero-tag">{story.category}</span>
          <h1>{story.title}</h1>
          <p>
            <Clock3 size={15} />
            {prettyDate(story.date, true)}
            <span>•</span>
            {byId[story.match].series}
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
  return (
    <>
      <Scroller
        name="Featured Matches"
        icon={<Radio className="accent" size={23} />}
        href="#/scores"
        cards={4}
      >
        {featured.map((id) => (
          <MatchCard key={id || "demo"} game={byId[id]} />
        ))}
      </Scroller>
      <div className="home-grid">
        <Hero />
        <section className="panel latest">
          <div className="section-head">
            <h2>Latest News</h2>
            <SeeAll href="#/news" />
          </div>
          {stories.slice(1, 5).map((s) => (
            <StoryRow key={s.id} story={s} />
          ))}
        </section>
      </div>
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
            {stories.slice(5, 9).map((s) => (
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
            {["rajkot", "melbourne", "1543894", "1528710"].map((id) => (
              <a
                key={id}
                href={"#/series/" + encodeURIComponent(byId[id].series)}
                className="series-row"
              >
                {byId[id].series}
                <ArrowRight size={16} />
              </a>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
