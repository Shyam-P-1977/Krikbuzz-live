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
import { byId } from "./data/archive.js";

function route() {
  try {
    return location.hash.slice(2).split("/").map(decodeURIComponent);
  } catch {
    return [""];
  }
}

function Content({ path: [page, id, tab] }) {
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
      if (id === "demo") return <MatchTab tab={tab} />;
      if (game?.start) return <Fixture game={game} />;
      if (game?.innings)
        return (
          <ArchiveMatch key={id + tab} game={game} replay={tab === "replay"} />
        );
      return <Scores />;
    default:
      return <Home />;
  }
}

export default function App() {
  const stadium = useStadium();
  const [path, setPath] = useState(route);
  const [saved, setSaved] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("krikbuzz_saved")) || [];
    } catch {
      return [];
    }
  });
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
      <Library.Provider value={{ saved, toggle }}>
        <Header page={path[0]} />
        {stadium.wicketToast && (
          <button className="toast" onClick={() => stadium.setWicketToast("")}>
            {stadium.wicketToast} ×
          </button>
        )}
        <main className="container">
          <Content path={path} />
        </main>
        <footer>
          <div className="container">
            <Brand />
            <a href="#/scores">Scores</a>
            <a href="#/schedule">Schedule</a>
            <a href="#/news/saved">Saved stories</a>
            <small>
              Match archive from <a href="https://cricsheet.org/">Cricsheet</a>{" "}
              ·{" "}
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
    </Stadium.Provider>
  );
}
