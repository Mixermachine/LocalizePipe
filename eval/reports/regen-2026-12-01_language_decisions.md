# Language decisions — regen-2026-12-01

> The index is a judge-derived usability index, not a measurement.
> A colour describes the evaluated families on the judged cells of this run. RED means none of them
> passed; it never means the language is unsupported.

| field | value |
| --- | --- |
| instrument_sha256 | `b44bf86c0a409c2c` |
| policy_sha256 | `20bc82464eb886ea366e5f2b38988cd11a8dc651b3179eb1e7e1b5dc2c32d81f` |
| prompt_version | `v3-rows-status` |
| thresholds_sha256 | `3524e973195166191da3c5fb8228ea31e817fcc10cef438c5e07d5092774e660` |
| thresholds_version | `4` |
| minor_credit | `0.5` |
| cells_digest | `1f8179ef1ea59b6e0f87ff1d04c3c5bad81ac64e90678a1f08ddfa8cc9e7fb47` |
| strata | `[object Object]` |
| profile | `shipping` |
| sampling | temperature uncontrolled |

**5 languages**, 4 in the common cell set, 4 families.

| lang | colour | why | cells | families | veto j/d/b | certification |
| --- | --- | --- | --- | --- | --- | --- |
| hi | **AMBER** | index-translate-9b: score 8.41, 0/44 critical rows | 4/4 | index-translate-35b 8.3 / 0% clean<br>index-translate-9b 8.41<br>translategemma-12b 7.05 / 0% clean<br>translategemma-27b 8.18 / 0% clean | 2/1/0 | none |
| ja | **AMBER** | translategemma-27b: score 9.09, 2/44 critical rows | 4/4 | index-translate-35b 8.98 / 0% clean<br>index-translate-9b 8.64 / 0% clean<br>translategemma-12b 8.3 / 0% clean<br>translategemma-27b 9.09 / 0% clean | 1/1/2 | none |
| ko | **AMBER** | index-translate-9b: score 9.2, 1/44 critical rows | 4/4 | index-translate-35b 8.86 / 0% clean<br>index-translate-9b 9.2 / 0% clean<br>translategemma-12b 8.07 / 0% clean<br>translategemma-27b 8.18 / 0% clean | 1/1/2 | none |
| th | **GREEN** | index-translate-9b: score 9.09, 0/44 critical rows | 3/4 | index-translate-9b 9.09<br>translategemma-12b 7.5 / 0% clean<br>translategemma-27b 6.7 / 0% clean | 0/0/2 | none |
| uk | **AMBER** | index-translate-9b: score 8.07, 4/44 critical rows | 4/4 | index-translate-35b 7.16 / 0% clean<br>index-translate-9b 8.07 / 0% clean<br>translategemma-12b 0 / 0% clean<br>translategemma-27b 0 / 0% clean | 2/0/2 | none |

## Decision traces

### hi — AMBER

- rule: chosen family passed RED but not GREEN
- chosen: index-translate-9b score 8.41, veto-free 100%
- thresholds: green 9/1, red 7/0.2, grey 0.1, min_cells 3, minor_credit 0.5

### ja — AMBER

- rule: chosen family passed RED but not GREEN
- chosen: translategemma-27b score 9.09, veto-free 0%
- thresholds: green 9/1, red 7/0.2, grey 0.1, min_cells 3, minor_credit 0.5

### ko — AMBER

- rule: chosen family passed RED but not GREEN
- chosen: index-translate-9b score 9.2, veto-free 0%
- thresholds: green 9/1, red 7/0.2, grey 0.1, min_cells 3, minor_credit 0.5

### th — GREEN

- rule: chosen family >= green_score and veto-free >= green_veto_free
- chosen: index-translate-9b score 9.09, veto-free 100%
- excluded: index-translate-35b (not judged)
- thresholds: green 9/1, red 7/0.2, grey 0.1, min_cells 3, minor_credit 0.5

### uk — AMBER

- rule: chosen family passed RED but not GREEN
- chosen: index-translate-9b score 8.07, veto-free 0%
- thresholds: green 9/1, red 7/0.2, grey 0.1, min_cells 3, minor_credit 0.5

