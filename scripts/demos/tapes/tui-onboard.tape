# Synthetic demo: Lore Charm TUI guided onboarding wizard (Huh)
# Invoked by scripts/demos/record.ts with a fresh empty XDG_CONFIG_HOME.
Output "@OUTPUT_FILE@"
Set Shell "bash"
Set FontFamily "IBM Plex Mono"
Set FontSize 15
Set Width 1100
Set Height 680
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

Type "lore tui onboard"
Enter
Sleep 2s

# Select "Register a new project" and enter synthetic Atlas details
Enter
Sleep 800ms
Type "atlas"
Enter
Sleep 800ms
Type "@ATLAS_POLICY@"
Enter
Sleep 800ms
Type "@ATLAS_WEB@"
Enter
Sleep 1.5s

# Cancel preview cleanly without mutating real state
Ctrl+C
Sleep 800ms
