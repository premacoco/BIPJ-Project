(() => {
  function display(value) {
    return value?.replace(/^(.+) - (\d{5})$/, '$2 - $1') ?? '';
  }

  // Preserve the industry representation used by saved assessments.
  function stored(value) {
    const match = /^([0-9]{5})(?: - .+)?$/.exec(value);
    const label = match && ShieldSsicCatalogue.find(option => option.startsWith(match[1] + ' - '));
    return (label || value).replace(/^(\d{5}) - (.+)$/, '$2 - $1');
  }

  function bind(input) {
    const popup = document.getElementById('ssic-popup');
    const list = document.getElementById('ssic-options');
    const toggle = document.getElementById('ssic-toggle');
    const noResults = document.getElementById('ssic-no-results');
    const activityName = document.getElementById('ssic-activity-name');
    let activeOption = null;

    function setOpen(open) {
      popup.hidden = !open;
      input.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-expanded', String(open));
      activeOption?.setAttribute('aria-selected', 'false');
      activeOption = null;
      input.removeAttribute('aria-activedescendant');
    }

    function show(query) {
      const term = query.trim().toLowerCase();
      const matches = ShieldSsicCatalogue.filter(label => label.toLowerCase().includes(term));
      list.replaceChildren(...matches.map((label, index) => {
        const option = document.createElement('li');
        option.id = 'ssic-option-' + index;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.textContent = label;
        return option;
      }));
      noResults.hidden = matches.length > 0;
      setOpen(true);
      popup.scrollTop = 0;
    }

    function choose(option) {
      input.value = option.textContent;
      input.focus();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setOpen(false);
    }

    function updateActivityName() {
      const name = /^\d{5} - (.+)$/.exec(input.value)?.[1] ?? '';
      activityName.textContent = name;
      activityName.hidden = !name;
    }

    input.addEventListener('input', () => {
      updateActivityName();
      show(input.value);
    });
    toggle.addEventListener('click', () => {
      const open = popup.hidden;
      input.focus();
      if (open) show('');
      else setOpen(false);
    });
    list.addEventListener('pointerdown', event => {
      if (event.target.closest('[role="option"]')) event.preventDefault();
    });
    list.addEventListener('click', event => {
      const option = event.target.closest('[role="option"]');
      if (option) choose(option);
    });
    input.closest('.ssic-picker').addEventListener('focusout', event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    });
    document.addEventListener('pointerdown', event => {
      if (!input.closest('.ssic-picker').contains(event.target)) setOpen(false);
    });

    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !popup.hidden) {
        event.preventDefault();
        setOpen(false);
      } else if (event.key === 'Enter' && !popup.hidden && activeOption) {
        event.preventDefault();
        choose(activeOption);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (popup.hidden) show('');
        const next = event.key === 'ArrowDown'
          ? activeOption?.nextElementSibling ?? list.firstElementChild
          : activeOption?.previousElementSibling ?? list.lastElementChild;
        if (!next) return;
        activeOption?.setAttribute('aria-selected', 'false');
        activeOption = next;
        next.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', next.id);
        next.scrollIntoView({ block: 'nearest' });
      }
    });

    updateActivityName();
    return updateActivityName;
  }

  window.ShieldSsicPicker = { bind, display, stored };
})();
