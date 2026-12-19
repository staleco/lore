(() => {
	const root = document.documentElement;
	const themeButton = document.querySelector('#theme-toggle');

	function readStoredTheme() {
		try {
			const saved = localStorage.getItem('lore-theme');
			return saved === 'light' || saved === 'dark' ? saved : null;
		} catch {
			return null;
		}
	}

	function saveTheme(mode) {
		try {
			localStorage.setItem('lore-theme', mode);
		} catch {
			// Ignore storage failures in restricted contexts.
		}
	}

	function syncThemeButton(isDark) {
		if (!themeButton) return;
		themeButton.setAttribute('aria-pressed', String(isDark));
		themeButton.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
		themeButton.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
	}

	// Default to Figma's Light Mode (Archival Drafting Paper) unless user explicitly opted into dark.
	const initial = readStoredTheme() ?? 'light';
	root.dataset.theme = initial;
	syncThemeButton(initial === 'dark');

	if (themeButton) {
		themeButton.addEventListener('click', () => {
			const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
			root.dataset.theme = next;
			saveTheme(next);
			syncThemeButton(next === 'dark');
		});
	}

	// Enhance Markdown fenced <pre> blocks in .prose with TerminalCard chrome + Copy button.
	for (const pre of document.querySelectorAll('.prose > pre')) {
		if (pre instanceof HTMLElement) {
			pre.style.backgroundColor = '';
		}
		const lang = pre.getAttribute('data-language') || 'code';
		const wrapper = document.createElement('div');
		wrapper.className = 'terminal-card';
		const bar = document.createElement('div');
		bar.className = 'terminal-bar';
		const label = document.createElement('span');
		label.className = 'mono-label';
		label.textContent = lang;
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'copy-btn';
		btn.textContent = 'Copy';
		bar.append(label, btn);
		pre.parentNode?.insertBefore(wrapper, pre);
		wrapper.append(bar, pre);
	}

	// Copy buttons inside TerminalCard blocks
	for (const btn of document.querySelectorAll('.copy-btn')) {
		btn.addEventListener('click', async () => {
			const card = btn.closest('.terminal-card');
			const code = card?.querySelector('pre code') ?? card?.querySelector('pre');
			if (!code) return;
			const text = code.textContent ?? '';
			try {
				await navigator.clipboard.writeText(text);
				btn.textContent = 'COPIED';
			} catch {
				const range = document.createRange();
				range.selectNodeContents(code);
				const sel = window.getSelection();
				sel?.removeAllRanges();
				sel?.addRange(range);
				btn.textContent = 'SELECTED';
			}
			setTimeout(() => {
				btn.textContent = 'COPY';
			}, 1800);
		});
	}

	// Active "On this page" TOC highlighting
	const tocLinks = [...document.querySelectorAll('.toc-list a[href^="#"]')];
	if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
		const map = new Map();
		for (const link of tocLinks) {
			const id = link.getAttribute('href')?.slice(1);
			const target = id ? document.getElementById(id) : null;
			if (target) map.set(target, link);
		}
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					for (const l of tocLinks) l.removeAttribute('aria-current');
					map.get(entry.target)?.setAttribute('aria-current', 'location');
				}
			},
			{ rootMargin: '-20% 0px -65% 0px' },
		);
		for (const target of map.keys()) observer.observe(target);
	}

	// Progressive-enhancement filter on /docs/ library index
	const filterInput = document.querySelector('#docs-filter');
	const filterCount = document.querySelector('#docs-filter-count');
	const filterEmpty = document.querySelector('#docs-filter-empty');
	if (filterInput instanceof HTMLInputElement) {
		const cards = [...document.querySelectorAll('[data-category-card]')];
		const items = [...document.querySelectorAll('[data-doc-item]')];
		const total = items.length;

		function applyDocsFilter() {
			const terms = filterInput.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
			let matched = 0;

			for (const card of cards) {
				let cardMatches = 0;
				for (const item of card.querySelectorAll('[data-doc-item]')) {
					const haystack = item.getAttribute('data-search') ?? '';
					const visible = terms.every((term) => haystack.includes(term));
					item.hidden = !visible;
					if (visible) {
						cardMatches += 1;
						matched += 1;
					}
				}
				card.hidden = cardMatches === 0;
			}

			if (filterCount) {
				filterCount.textContent =
					terms.length === 0 ? `${total} docs` : `${matched} / ${total} docs`;
			}
			if (filterEmpty) {
				filterEmpty.hidden = matched > 0;
			}
		}

		filterInput.addEventListener('input', applyDocsFilter);
		filterInput.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') {
				filterInput.value = '';
				applyDocsFilter();
				filterInput.blur();
			}
		});

		document.addEventListener('keydown', (event) => {
			if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
			const active = document.activeElement;
			if (
				active instanceof HTMLInputElement ||
				active instanceof HTMLTextAreaElement ||
				(active instanceof HTMLElement && active.isContentEditable)
			) {
				return;
			}
			event.preventDefault();
			filterInput.focus();
		});
	}
})();
