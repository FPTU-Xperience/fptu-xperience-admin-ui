import './Tabs.css';
export function Tabs({ items, active, onChange }) {
  return (
    <div
      className="tabs-content"
      role="tablist"
      onKeyDown={(event) => {
        const tabs = [...event.currentTarget.querySelectorAll('[role="tab"]')];
        const index = tabs.indexOf(event.target);
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[
          event.key
        ];
        if (next === undefined || index < 0) return;
        event.preventDefault();
        const tab = tabs[(next + tabs.length) % tabs.length];
        tab.focus();
        tab.click();
      }}
    >
      {items.map((item) => (
        <button
          type="button"
          role="tab"
          aria-selected={active === item.id}
          tabIndex={
            active === item.id || (!items.some((i) => i.id === active) && item === items[0])
              ? 0
              : -1
          }
          key={item.id}
          className={`tabs-button ${
            active === item.id ? 'tabs-button-state-active' : 'tabs-button-state-inactive'
          }`}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count !== undefined && (
            <span
              className={`tabs-text ${
                active === item.id ? 'tabs-text-state-active' : 'tabs-text-state-inactive'
              }`}
            >
              {item.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
