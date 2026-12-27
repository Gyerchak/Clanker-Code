# Shotplan

Calculate contiguous frame ranges for an animatic or render batch. Give Shotplan an integer frame rate and the length of each shot in frames. The output uses half-open ranges, so the end of one shot is the first frame of the next. Total duration rounds to the nearest millisecond.

```sh
blood check
blood test
blood run -- 24 48 36
```

This example plans two shots, `[0,48)` and `[48,84)`. Together they run for 3.5 seconds.

Run `blood build` to compile the command. From the project directory, `./shotplan 24 48 36` runs the resulting binary on Linux or macOS.
