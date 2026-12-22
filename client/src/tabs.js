export function navigateTabs(event) {
  const tabs = Array.from(event.currentTarget.querySelectorAll('[role="tab"]'));
  const current = tabs.indexOf(event.target);
  const next = {
    ArrowRight: (current + 1) % tabs.length,
    ArrowLeft: (current + tabs.length - 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[event.key];
  if (!Number.isInteger(next)) return;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
