# Synthetic demo: Lore Charm TUI read-only documentation browser
# Invoked by scripts/demos/record.ts with isolated XDG_CONFIG_HOME and synthetic Atlas project.
Output "@OUTPUT_FILE@"
Set Shell "bash"
Set FontFamily "IBM Plex Mono"
Set FontSize 15
Set Width 1200
Set Height 720
Set Padding 20
Set WindowBar Colorful
Set BorderRadius 12
Set TypingSpeed 45ms
Set Theme { "name": "Lore Illuminated Twilight", "black": "#171a28", "red": "#f08ab0", "green": "#4cd396", "yellow": "#f2b450", "blue": "#6b93ff", "magenta": "#b094e8", "cyan": "#6b93ff", "white": "#f3f1ea", "brightBlack": "#84817a", "brightRed": "#f08ab0", "brightGreen": "#4cd396", "brightYellow": "#f2b450", "brightBlue": "#6b93ff", "brightMagenta": "#b094e8", "brightCyan": "#a4a29a", "brightWhite": "#ffffff", "background": "#10121c", "foreground": "#f3f1ea", "selection": "#262b3d", "cursor": "#6b93ff" }

Hide
Type "export PS1='$ '"
Enter
Type "clear"
Enter
Show

Type "lore tui --project atlas"
Enter
Sleep 2s

# Browse and open a document
Type "j"
Sleep 600ms
Enter
Sleep 1.5s

# Live search across Atlas docs
Type "/"
Sleep 400ms
Type "confinement"
Enter
Sleep 1.5s

# Inspect ADR table (2) with read-only template preview, Overview (3) with audit toggle, and Skills (4) with template preview
Type "2"
Sleep 1.2s
Type "n"
Sleep 400ms
Type "Use retry queue"
Enter
Sleep 1.5s
Escape
Sleep 600ms
Type "3"
Sleep 1.5s
Type "d"
Sleep 1.2s
Escape
Sleep 600ms
Type "4"
Sleep 1.2s
Type "e"
Sleep 1.2s
Type "e"
Sleep 1.2s
Type "f"
Sleep 400ms
Type "staged"
Enter
Sleep 1.5s
Type "1"
Sleep 800ms

# Cycle category filter, toggle theme (Illuminated Twilight <-> Archival Drafting Paper) and help
Type "c"
Sleep 1s
Type "t"
Sleep 1.5s
Type "t"
Sleep 1s
Type "?"
Sleep 1.5s
Type "q"
Sleep 800ms
