import { useEffect, useState } from "react";
import useStadium from "./useStadium.js";
import Header from "./components/Header.jsx";
import Home from "./components/Home.jsx";
import AuthModal from "./components/AuthModal.jsx";
import { Brand, Library, Stadium } from "./components/Common.jsx";
import {
  Fixture,
  News,
  Rankings,
  Scores,
  Series,
  Teams,
} from "./components/Explore.jsx";
import MatchTab, { ArchiveMatch } from "./components/MatchTab.jsx";
import { Cricket, useCoverage, useCricket } from "./useCricket.js";
import { Trophy } from "lucide-react";

function route() {
  try {
    return location.hash.slice(2).split("/").map(decodeURIComponent);
  } catch {
    return [""];
  }
}

function Content({ path: [page, id, tab], onTabClick }) {
  const { byId, cardError } = useCricket();
  const game = byId[id];
  switch (page) {
    case "scores":
      return <Scores key={id} section={id} />;
    case "schedule":
      return <Scores calendar />;
    case "series":
      return <Series name={id} />;
    case "rankings":
      return <Rankings />;
    case "news":
      return <News key={id} id={id} />;
    case "teams":
      return <Teams code={id} player={tab} />;
    case "match":
      if (id === "demo") return <MatchTab tab={tab} onTabClick={onTabClick} />;
      if (game?.start) return <Fixture key={id} game={game} />;
      if (game?.innings)
        return (
          <ArchiveMatch key={id + tab} game={game} replay={tab === "replay"} />
        );
      if (id?.startsWith("cb-") && !cardError)
        return <p className="page">Loading match…</p>;
      return <Scores />;
    default:
      return <Home />;
  }
}

export default function App() {
  const stadium = useStadium();
  const [theme, setTheme] = useState(
    document.documentElement.dataset.theme || "dark",
  );
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]').content =
      next === "light" ? "#006b57" : "#0b171e";
    try {
      localStorage.setItem("krikbuzz_theme", next);
    } catch {}
    setTheme(next);
  }
  const reward = stadium.reward;
  const [path, setPath] = useState(route);
  // Render a selected tab in the click event, before the async hashchange.
  function onTabClick(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    location.hash = event.currentTarget.hash;
    setPath(route());
  }
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("krikbuzz_saved")) || [];
    } catch {
      return [];
    }
  });
  const coverage = useCoverage(path, saved);
  function toggle(id) {
    const next = saved.includes(id)
      ? saved.filter((k) => k !== id)
      : [...saved, id];
    setSaved(next);
    try {
      localStorage.setItem("krikbuzz_saved", JSON.stringify(next));
    } catch {}
  }
  useEffect(() => {
    const change = () => {
      setPath(route());
      window.scrollTo(0, 0);
    };
    const close = (e) => {
      if (e.key === "Escape") stadium.setAuthModalMode(null);
    };
    window.addEventListener("hashchange", change);
    document.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("hashchange", change);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <Stadium.Provider value={stadium}>
      <Cricket.Provider value={coverage}>
        <Library.Provider value={{ saved, toggle }}>
          <a
            className="skip-link"
            href="#content"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById("content").focus();
            }}
          >
            Skip to content
          </a>
          <Header page={path[0]} theme={theme} toggleTheme={toggleTheme} />
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="reward-area"
          >
            {reward && (
              <div key={reward._id} className="reward-pop">
                <Trophy size={22} />
                <div>
                  <strong>
                    {reward.pointsAwarded === 10
                      ? "+10 Exact!"
                      : reward.pointsAwarded === 3
                        ? "+3 Close!"
                        : "No points this over"}
                  </strong>
                  <span>
                    Innings {reward.innings} · Over {reward.over} settled
                  </span>
                </div>
              </div>
            )}
          </div>
          {stadium.wicketToast && (
            <button
              className="toast"
              onClick={() => stadium.setWicketToast("")}
            >
              {stadium.wicketToast} ×
            </button>
          )}
          <main id="content" tabIndex={-1} className="container">
            <Content path={path} onTabClick={onTabClick} />
          </main>
          <footer>
            <div className="container">
              <Brand />
              <a href="#/scores">Scores</a>
              <a href="#/schedule">Schedule</a>
              <a href="#/news/saved">Saved stories</a>
              <small>
                Scores from{" "}
                <a href="https://www.cricbuzz.com/cricket-match/live-scores">
                  Cricbuzz
                </a>{" "}
                · News from ESPNcricinfo and BBC Sport · Archive from{" "}
                <a href="https://cricsheet.org/">Cricsheet</a> ·{" "}
                <a href="https://opendatacommons.org/licenses/by/1-0/">
                  ODC Attribution 1.0
                </a>{" "}
                · AI-generated illustrations
              </small>
            </div>
          </footer>
          {stadium.authModalMode && (
            <AuthModal
              initialMode={stadium.authModalMode}
              onClose={() => stadium.setAuthModalMode(null)}
              onAuthSuccess={stadium.handleAuthSuccess}
            />
          )}
        </Library.Provider>
      </Cricket.Provider>
    </Stadium.Provider>
  );
}
