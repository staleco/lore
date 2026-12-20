# Synthetic demo: themed Lore read-only CLI browsing
# Invoked by scripts/demos/record.ts with isolated XDG_CONFIG_HOME and synthetic Atlas project.
Output "@OUTPUT_FILE@"
Set Shell "bash"
Set FontFamily "IBM Plex Mono"
Set FontSize 15
Set Width 1100
Set Height 640
Set Padding 24
Set WindowBar Colorful
Set BorderRadius 12
Set TypingSpeed 40ms
Set Theme { "name": "Lore Illuminated Twilight", "black": "#171a28", "red": "#f08ab0", "green": "#4cd396", "yellow": "#f2b450", "blue": "#6b93ff", "magenta": "#b094e8", "cyan": "#6b93ff", "white": "#f3f1ea", "brightBlack": "#84817a", "brightRed": "#f08ab0", "brightGreen": "#4cd396", "brightYellow": "#f2b450", "brightBlue": "#6b93ff", "brightMagenta": "#b094e8", "brightCyan": "#a4a29a", "brightWhite": "#ffffff", "background": "#10121c", "foreground": "#f3f1ea", "selection": "#262b3d", "cursor": "#6b93ff" }

Hide
Type "export PS1='$ '"
Enter
Type "clear"
Enter
Show

Type "lore list --project atlas"
Enter
Sleep 1.5s

Type "lore search \"confinement\" --project atlas"
Enter
Sleep 1.8s

Type "lore adr list --project atlas"
Enter
Sleep 1.8s

Type "lore skill list"
Enter
Sleep 1.5s

Type "lore docs check --project atlas"
Enter
Sleep 1.8s

Type "lore status --workspace \"$ATLAS_WEB\""
Enter
Sleep 2.5s
