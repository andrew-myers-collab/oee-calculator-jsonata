# oee-calculator-jsonata

[![ci](https://github.com/andrew-myers-collab/oee-calculator-jsonata/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/oee-calculator-jsonata/actions/workflows/ci.yml)

Overall equipment effectiveness (OEE) is often computed in spreadsheets with a different definition at each site, so two numbers called "OEE" cannot be compared. This tool reads machine state logs and production counts, computes availability, performance, quality, and OEE per machine and shift with one stated set of formulas, prints a loss Pareto that shows where the lost time went, and runs data checks. It is a port of the Python tool `oee-calculator` to JSONata: every formula and rule is a JSONata expression in `expr/`, and a small Node.js runner reads the files and calls the expressions. Node.js 20 or later, one dependency (`jsonata`).

## Quick start

```
npm ci
npm run demo
```

The demo prints the report for the synthetic files in `samples/`. The full command line:

```
node bin/oee.js report --states samples/states.csv --counts samples/counts.csv --shifts samples/shifts.json --products samples/products.csv
node bin/oee.js pareto <inputs> --machine DEMO-M01 --by category --top 5
node bin/oee.js check  <inputs>
```

Options for all commands: `--from DATE`, `--to DATE` (shift start dates, `YYYY-MM-DD`), `--machine M`, `--format text|csv|json`, `--out FILE`. `--by reason|category` and `--top N` are for `pareto` only. Without `--from` and `--to`, the report covers the shifts that touch the span of the state rows. Exit codes: 0 ok, 1 a check of severity error fired, 2 usage or file error. Findings go to stderr for `report` and `pareto` (report JSON carries them in its `findings` list).

Run the tests: `node --test`

## Sample output

`npm run demo` (exit code 0). The first row is the reference shift. The 21:40 to 22:20 stop on `DEMO-M01` is split 20 minutes into SWING and 20 into NIGHT.

```
DEMO-M01  2026-11-02 DAY    PPT 450.0  A 90.0%  P 86.4%  Q 95.0%  OEE 73.9%  good 665/700
DEMO-M01  2026-11-02 SWING  PPT 480.0  A 95.8%  P 83.3%  Q 97.0%  OEE 77.4%  good 743/766
DEMO-M01  2026-11-02 NIGHT  PPT 450.0  A 95.6%  P 85.9%  Q 96.1%  OEE 78.9%  good 710/739
DEMO-M01  2026-11-03 DAY    PPT 450.0  A 93.3%  P 83.3%  Q 96.9%  OEE 75.3%  good 678/700
DEMO-M01  2026-11-03 SWING  PPT 480.0  A 95.8%  P 85.9%  Q 96.1%  OEE 79.1%  good 759/790
DEMO-M01  2026-11-03 NIGHT  PPT 450.0  A 94.4%  P 89.1%  Q 98.2%  OEE 82.6%  good 743/757
DEMO-M01  TOTAL             PPT 2760.0  A 94.2%  P 85.6%  Q 96.5%  OEE 77.9%  good 4298/4452
DEMO-M02  2026-11-02 DAY    PPT 450.0  A 93.3%  P 82.5%  Q 97.0%  OEE 74.7%  good 448/462
DEMO-M02  2026-11-02 SWING  PPT 480.0  A 100.0%  P 86.2%  Q 95.7%  OEE 82.5%  good 528/552
DEMO-M02  2026-11-02 NIGHT  PPT 450.0  A 97.8%  P 89.0%  Q 93.0%  OEE 79.8%  good 613/659
DEMO-M02  2026-11-03 DAY    PPT 450.0  A 96.7%  P 86.2%  Q 95.8%  OEE 79.8%  good 479/500
DEMO-M02  2026-11-03 SWING  PPT 420.0  A 100.0%  P 88.8%  Q 98.6%  OEE 87.5%  good 490/497
DEMO-M02  2026-11-03 NIGHT  PPT 450.0  A 90.0%  P 80.0%  Q 97.0%  OEE 69.8%  good 419/432
DEMO-M02  TOTAL             PPT 2700.0  A 96.3%  P 85.5%  Q 96.0%  OEE 79.0%  good 2977/3102

Top 5 losses by reason, all machines and shifts
Speed and minor stops     750.0 min   63.6%  cum  63.6%  ###############################
Scrap and rework          168.8 min   14.3%  cum  77.9%  #######
JAM-INFEED                 70.0 min    5.9%  cum  83.9%  ##
CHANGEOVER                 50.0 min    4.2%  cum  88.1%  ##
SENSOR-FAULT               45.0 min    3.8%  cum  91.9%  #
```

`pareto --machine DEMO-M01 --by category`:

```
Loss Pareto by category (minutes)
Speed and minor stops     374.0 min   61.2%  cum  61.2%  ##############################
Availability loss         160.0 min   26.2%  cum  87.4%  #############
Scrap and rework           77.0 min   12.6%  cum 100.0%  ######
```

`check` on `samples/defects/` lists one finding per planted defect and exits 1:

```
OEE001 error   DEMO-M01 2026-11-02 DAY: performance 123.5% is above 100%: check ideal cycle time and counts
OEE011 error   DEMO-M01 2026-11-02 08:00: two state rows at the same time (lines 3 and 4)
OEE012 error   DEMO-M01 2026-11-02 08:00: count row line 3: total 50, good 60
OEE013 error   DEMO-M01 2026-11-02 12:00: product 'DEMO-P999' is not in the products file (line 4)
OEE014 info    DEMO-M01 2026-11-02 DAY: RUN during a break for 30.0 min, counted as planned
OEE015 error   DEMO-M01 2026-11-02 09:00: DOWN row without a reason (line 6)
```

## Input files

| File | Columns | Notes |
|---|---|---|
| states CSV | `timestamp,machine,state,reason` | One row per state change. A state lasts until the next row of the same machine. `state` is `RUN`, `DOWN`, `PLANNED`, or `IDLE`. The last row closes at the end of the report window. |
| counts CSV | `timestamp,machine,product,total,good` | Increments per interval, not running totals. The timestamp is the end of the interval. |
| products CSV | `product,ideal_cycle_s` | Seconds per unit at the ideal rate, greater than 0. |
| shifts JSON | `utc_offset`, `shifts[]` with `name`, `start`, `end`, `breaks` | A shift whose end is before its start crosses midnight and belongs to the date it starts. Shifts must cover 24 hours without overlap. |

Timestamps are ISO 8601 with a UTC offset, for example `2026-11-02T07:00:00-06:00`.

## Formulas

All times are in minutes, kept as floats, and rounded to one decimal only in text and CSV output.

| Symbol | Definition |
|---|---|
| ST | shift end - shift start, minus unknown time before the first state row (OEE010) |
| PST | break time + time in `PLANNED` + time in `IDLE` |
| PPT | ST - PST |
| DT | time in `DOWN`, outside breaks |
| RT | PPT - DT |
| IPT, GIT | sum of total (IPT) or good (GIT) count x ideal_cycle_s / 60 |
| A, P, Q | RT / PPT, IPT / RT, good / total |
| OEE | A x P x Q |
| OEE_direct | GIT / PPT, printed as `OEE` (the headline) |

Losses add up to PPT - GIT: availability loss = DT by reason, performance loss = RT - IPT ("Speed and minor stops"), quality loss = IPT - GIT ("Scrap and rework"). PPT = 0 gives n/a for A, P, Q, OEE and no loss. RT = 0 gives P n/a and OEE 0. Total count 0 gives Q n/a. A machine total adds the times and counts of its shifts, then divides. A count belongs to the shift that holds its timestamp; a count exactly on a shift start belongs to the earlier shift.

## Checks

| ID | Severity | Fires when |
|---|---|---|
| OEE001 | error | P is above 1.0. Values are not capped. |
| OEE002 | warning | A, P, Q, or OEE is outside 0..1 for another reason. |
| OEE010 | error | Minutes in a shift before the machine's first state row. They are left out of ST and PPT. |
| OEE011 | error | Two state rows for one machine have the same timestamp. |
| OEE012 | error | A count row has good > total, or a negative value. |
| OEE013 | error | A count row names a product that is not in the products file. |
| OEE014 | info | The state is RUN during a break. The time counts as planned. |
| OEE015 | error | A `DOWN` or `PLANNED` row has an empty reason. |
| OEE016 | warning | Counts are logged while the machine state is `DOWN` or `PLANNED`. |
| SHF001 | error | The shifts do not tile 24 hours. |
| SHF002 | error | A break is outside its shift. |

Count rows that fire OEE012 or OEE013 are left out of the sums. If SHF001 or SHF002 fires, the tool prints the findings and computes nothing.

## Design notes

- **The expressions are the program.** Each file in `expr/` is one stage or rule group: `inputs` (parse and validate the files), `shift-checks` (SHF001, SHF002), `calendar` (report window and dated shift instances), `counts` (OEE012, OEE013), `times` (split state spans at shift and break edges, sum minutes and counts), `metrics` (the formulas and zero rules), `checks` (the other OEE checks, sorted), `pareto`, and three `render-*` files for text, CSV, and JSON.
- **JavaScript is plumbing only.** `src/csv.js` turns CSV text into JSON rows with line numbers. `src/engine.js` calls the stages in order and passes each result to the next. `bin/oee.js` parses the command line, prints, and sets the exit code.
- **Errors.** An expression stops a run with `$error("...")`. The runner turns that into `error: ...` on stderr and exit code 2.
- **One custom function, `$fixed(x, digits)`.** It formats a number with a fixed number of decimals the same way as Python's `"%.1f"`: it rounds the exact binary value, and an exact tie goes to the even digit. JSONata's `$formatNumber` rounds the shortest decimal text instead, so 0.35 gives "0.4" there but "0.3" in the original. The text and CSV outputs must match the original digit for digit.
- **Golden files.** `golden/inputs/` holds four synthetic input sets (the samples, the defect samples, an edge set with unknown time, IDLE, breaks, a blank reason, PPT = 0 and RT = 0 shifts, and an invalid shift calendar). `golden/expected/` holds the exit code, stdout, and stderr of the original for 16 commands. The tests run the same commands on the port. JSON numbers must be equal after rounding to 6 decimals; text and CSV must be equal character for character. `node tools/make-golden.js <folder of the original> [python]` rebuilds the expected files.
- **Shared rules from the original.** IDLE is planned stop time. OEE_direct is the headline. P above 100% is not capped and is left out of the Pareto as a gain. Totals sum first and then divide.

## Differences from the original

- The command is `node bin/oee.js` (or `npm run demo` for the demo), not `python -m oee_calculator`. Usage text differs, and option prefixes (for example `--form` for `--format`) are not accepted.
- JSON output prints whole floats without `.0` (`450`, not `450.0`). The values are the same.
- Timestamps must use the extended ISO 8601 form (`YYYY-MM-DDTHH:MM[:SS[.fff]]` with `Z`, `+HH:MM`, or `+HHMM`; a space is accepted for `T`). Python also accepts some other forms, such as the basic form without separators.
- The text of some exit-2 messages differs: unreadable files, invalid JSON, and missing keys in the shifts file. The exit code is the same.
- All four input files are read before any of them is checked, so with two bad files the first message can differ.
- `tools/gen_samples.py` is not ported. The sample files are copies of the original's synthetic samples.

## Limits

- One fixed UTC offset per shifts file. Daylight saving changes are not handled.
- Counts are increments per interval, not running totals.
- No small-stop threshold. Short stops that the log shows as `RUN` stay in performance loss.
- A count that falls outside every shift in the report window is ignored.
- Numbers above about 1e21 minutes are not formatted correctly by `$fixed`.
- No TEEP, utilization, labor efficiency, cost of losses, or charts. No real-time collection.

All data is synthetic.

## License

MIT. See `LICENSE`.
