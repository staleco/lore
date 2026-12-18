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
})();
