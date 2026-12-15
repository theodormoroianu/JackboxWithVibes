# Custom sounds

Drop audio files here named after a sound slot to replace the built-in
synthesised sound. Any of `.mp3 .ogg .wav .m4a .webm .flac` works; the file name
(without extension) is the slot. Reload the display page after adding files.

Music (loops):

| slot            | when                                  |
| --------------- | ------------------------------------- |
| `lobby_music`   | lobby / game menu                     |
| `think_music`   | category pick, writing lies, choosing |
| `reveal_music`  | revealing the answers                 |
| `results_music` | scoreboard and game over              |

Effects:

| slot          | when                                   |
| ------------- | -------------------------------------- |
| `join`        | a player joins the lobby               |
| `round_intro` | round title card                       |
| `category`    | category choices appear                |
| `question`    | the question appears                   |
| `submit`      | a player submits a lie / answer        |
| `tick`        | each of the last 5 seconds             |
| `times_up`    | lies are in, time to choose            |
| `reveal`      | an answer is revealed                  |
| `fooled`      | "it's a lie!"                          |
| `truth`       | the truth is revealed                  |
| `points`      | points awarded                         |
| `scores`      | scoreboard appears                     |
| `winner`      | game over fanfare                      |
| `like`        | (reserved)                             |

Example: `sounds/lobby_music.mp3`, `sounds/fooled.wav`.
