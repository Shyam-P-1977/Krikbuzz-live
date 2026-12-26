import { useContext, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  Bookmark,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Sun,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { squad, stage, title } from "../data/archive.js";
import { useCricket } from "../useCricket.js";
import { Brand, Flag, Library, Stadium } from "./Common.jsx";

const nav = [
  ["", "Home"],
  ["scores", "Live Scores"],
  ["schedule", "Schedule"],
  ["series", "Series"],
  ["teams", "Teams"],
  ["news", "News"],
  ["rankings", "Rankings"],
  ["match/demo", "Match Centre"],
];
const searchData = ({ games, series, teams, stories }) => [
  {
    label: "Mumbai Mavericks vs Bengaluru Strikers",
    detail: "Live simulation",
    path: "match/demo",
  },
  ...Object.entries(teams).map(([id, label]) => ({
    label,
    detail: "Team",
    path: "teams/" + id,
    tags: id,
  })),
  ...stories.map((s) => ({
    label: s.title,
    detail: "News",
    path: "news/" + s.id,
    external: s.publisher && s.source,
  })),
  ...series.map((s) => ({
    label: s,
    detail: "Series",
    path: "series/" + encodeURIComponent(s),
  })),
  ...games.map((m) => ({
    label: title(m) + " · " + stage(m),
    tags: m.teams.join(" ") + " " + m.city + " " + m.series + " " + m.date,
    detail: m.city + " · " + m.date,
    path: "match/" + m.id,
  })),
  ...Object.keys(teams).flatMap((code) =>
    squad(code).map((name) => ({
      label: name,
      detail: teams[code],
      path: "teams/" + code + "/" + encodeURIComponent(name),
    })),
  ),
];

function SearchBox({ close }) {
  const [query, setQuery] = useState("");
  const dialog = useRef(null);
  const words = query.toLowerCase().trim().split(/\s+/);
  const hits = searchData(useCricket())
    .filter((item) =>
      words.every((w) =>
        (item.label + " " + (item.tags || "")).toLowerCase().includes(w),
      ),
    )
    .slice(0, query.trim() ? 35 : 7);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="search-dialog"
      aria-label="Search Krikbuzz"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (hits.length) {
              if (hits[0].external)
                window.open(hits[0].external, "_blank", "noopener,noreferrer");
              else location.hash = "/" + hits[0].path;
              close();
            }
          }}
        >
          <Search size={21} />
          <input
            placeholder="Search teams, players, matches and news"
            aria-label="Search Krikbuzz"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <button type="button" aria-label="Close search" onClick={close}>
            <X size={22} />
          </button>
        </form>
        <div className="search-hits">
          <h3 className="eyebrow">
            {query.trim() ? "Search results" : "Quick links"}
          </h3>
          {hits.map((hit) => (
            <a
              key={hit.path}
              href={hit.external || "#/" + hit.path}
              target={hit.external ? "_blank" : undefined}
              rel="noreferrer"
              onClick={close}
            >
              <span>{hit.label}</span>
              <small>{hit.detail}</small>
            </a>
          ))}
          {!hits.length && (
            <p>No results. Try a team name, a player’s surname or a city.</p>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default function Header({ page, theme, toggleTheme }) {
  const { teams, series } = useCricket();
  const {
    user,
    setAuthModalMode,
    handleLogout,
    toggleWicketAlerts,
    wicketAlertsEnabled,
  } = useContext(Stadium);
  const { saved } = useContext(Library);
  const [menu, setMenu] = useState("");
  const root = useRef(null);
  const close = () => setMenu("");
  const toggle = (id) => setMenu((prev) => (prev === id ? "" : id));
  useEffect(() => {
    function outside(e) {
      if (!root.current?.contains(e.target)) close();
    }
    function keyboard(e) {
      if (e.key === "Escape") close();
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setMenu("search");
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keyboard);
    window.addEventListener("hashchange", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keyboard);
      window.removeEventListener("hashchange", close);
    };
  }, []);
  const active =
    page === "match"
      ? location.hash.startsWith("#/match/demo")
        ? "match/demo"
        : "scores"
      : page;
  return (
    <header ref={root} className="topbar">
      <div className="container header-inner">
        <button
          className="hamburger icon"
          onClick={() => toggle("mobile")}
          aria-label="Navigation"
          aria-expanded={menu === "mobile"}
        >
          {menu === "mobile" ? <X /> : <Menu />}
        </button>
        <Brand />
        <nav
          className={"main-nav " + (menu === "mobile" ? "is-open" : "")}
          aria-label="Main"
        >
          {nav.map(([id, label]) => {
            const dropdown = id === "teams" || id === "series";
            return (
              <div
                key={label}
                className={"nav-link " + (id === active ? "active" : "")}
              >
                <a href={"#/" + id} onClick={close}>
                  {label}
                </a>
                {dropdown && (
                  <button
                    className="caret"
                    aria-label={"Show " + label}
                    aria-expanded={menu === id}
                    onClick={() => toggle(id)}
                  >
                    <ChevronDown size={14} />
                  </button>
                )}
                {menu && menu === id && (
                  <div className="popup nav-pop">
                    {id === "teams"
                      ? Object.entries(teams)
                          .slice(0, 8)
                          .map(([code, name]) => (
                            <a key={code} href={"#/teams/" + code}>
                              <Flag code={code} />
                              {name}
                            </a>
                          ))
                      : series.slice(0, 6).map((s) => (
                          <a key={s} href={"#/series/" + encodeURIComponent(s)}>
                            {s}
                          </a>
                        ))}
                    <a className="accent" href={"#/" + id}>
                      View all {label.toLowerCase()} <ChevronRight size={15} />
                    </a>
                  </div>
                )}
              </div>
            );
          })}
          <a className="mobile-saved" href="#/news/saved" onClick={close}>
            Saved stories ({saved.length})
          </a>
        </nav>
        <div className="header-actions">
          <button
            className="icon theme-toggle"
            onClick={toggleTheme}
            aria-label="Night Mode"
            aria-pressed={theme === "dark"}
            title={
              theme === "dark"
                ? "Switch to Daylight Mode"
                : "Switch to Night Mode"
            }
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <button
            className="icon"
            onClick={() => toggle("search")}
            title="Search (Ctrl+K)"
            aria-label="Search"
          >
            <Search />
          </button>
          <div className="menu-wrap">
            <button
              className="icon"
              onClick={() => toggle("alerts")}
              aria-label="Notifications"
              aria-expanded={menu === "alerts"}
            >
              {wicketAlertsEnabled ? <BellRing /> : <Bell />}
            </button>
            {menu === "alerts" && (
              <div className="popup alerts-pop">
                <h3>Notifications</h3>
                <button
                  onClick={toggleWicketAlerts}
                  aria-pressed={wicketAlertsEnabled}
                >
                  <Bell size={17} />
                  Wicket alerts <b>{wicketAlertsEnabled ? "On" : "Off"}</b>
                </button>
                <p>
                  Get notified when a wicket falls in the T5 simulation while
                  Krikbuzz is open.
                </p>
                <a href="#/news/saved" onClick={close}>
                  <Bookmark size={17} />
                  Saved stories ({saved.length})
                </a>
              </div>
            )}
          </div>
          <span className="split" />
          {user ? (
            <div className="menu-wrap">
              <button
                className="sign-in"
                onClick={() => toggle("user")}
                aria-expanded={menu === "user"}
              >
                <UserRound size={17} />
                <span className="user-pill-name">{user.name}</span>
              </button>
              {menu === "user" && (
                <div className="popup">
                  <a href="#/news/saved" onClick={close}>
                    <Bookmark size={16} />
                    Saved stories ({saved.length})
                  </a>
                  <button
                    onClick={() => {
                      handleLogout();
                      close();
                    }}
                  >
                    <LogOut size={17} />
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              className="sign-in"
              aria-label="Sign In / Join"
              onClick={() => {
                close();
                setAuthModalMode("login");
              }}
            >
              <UserRound size={17} />
              Sign In
            </button>
          )}
        </div>
      </div>
      {menu === "search" && <SearchBox close={close} />}
    </header>
  );
}
