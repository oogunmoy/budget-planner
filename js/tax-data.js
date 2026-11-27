/*
 * Budget Builder — tax data
 *
 * Every number that changes from year to year lives in this file. To roll the
 * app forward, add a new year under FEDERAL (copy the previous year and edit),
 * stamp each section with `verified` + `source`, and run the tests.
 *
 * Sections are resolved independently: if a year is missing a section (e.g. the
 * IRS has announced next year's HSA limits in May but not the tax brackets),
 * the app falls back to the most recent earlier year for that section and
 * shows it as an estimate.
 *
 * Loaded with a plain <script> tag so it also works when index.html is opened
 * straight from disk (file://), where fetch() is blocked.
 */
(function (root) {
    'use strict';

    const VERIFIED = '2026-11-27';

    const SECTIONS = ['brackets', 'retirement', 'hsa', 'fsa', 'fica', 'credits', 'deductions'];

    const FEDERAL = {
        2024: {
            brackets: {
                source: 'IRS Rev. Proc. 2023-34', verified: VERIFIED,
                rates: {
                    single: [[0, 0.10], [11600, 0.12], [47150, 0.22], [100525, 0.24], [191950, 0.32], [243725, 0.35], [609350, 0.37]],
                    married_jointly: [[0, 0.10], [23200, 0.12], [94300, 0.22], [201050, 0.24], [383900, 0.32], [487450, 0.35], [731200, 0.37]],
                    married_separately: [[0, 0.10], [11600, 0.12], [47150, 0.22], [100525, 0.24], [191950, 0.32], [243725, 0.35], [365600, 0.37]],
                    head_of_household: [[0, 0.10], [16550, 0.12], [63100, 0.22], [100500, 0.24], [191950, 0.32], [243700, 0.35], [609350, 0.37]]
                },
                standardDeduction: { single: 14600, married_jointly: 29200, married_separately: 14600, head_of_household: 21900 },
                additional65: { married: 1550, unmarried: 1950 }
            },
            retirement: {
                source: 'IRS Notice 2023-75', verified: VERIFIED,
                deferral: 23000, total415: 69000, catchUp50: 7500, catchUp60to63: null,
                rothCatchUpWageThreshold: null, compLimit: 345000, ira: 7000, iraCatchUp: 1000
            },
            hsa: { source: 'IRS Rev. Proc. 2023-23', verified: VERIFIED, self: 4150, family: 8300, catchUp55: 1000 },
            fsa: { source: 'IRS Rev. Proc. 2023-34; IRC §129', verified: VERIFIED, health: 3200, dependentCare: 5000, dependentCareMfs: 2500 },
            fica: { source: 'SSA 2024 COLA fact sheet', verified: VERIFIED, ssWageBase: 168600 },
            credits: { source: 'IRC §24', verified: VERIFIED, childTaxCredit: 2000, refundableChildTaxCredit: 1700, otherDependentCredit: 500 },
            deductions: {
                source: 'TCJA SALT cap', verified: VERIFIED,
                saltCap: 10000, saltPhaseDownThreshold: null, seniorDeduction: null,
                nonItemizerCharitable: null, charitableAgiFloor: 0, itemizedLimit37: false
            }
        },

        2025: {
            brackets: {
                source: 'IRS Rev. Proc. 2024-40; standard deduction raised by P.L. 119-21 (One Big Beautiful Bill Act)', verified: VERIFIED,
                rates: {
                    single: [[0, 0.10], [11925, 0.12], [48475, 0.22], [103350, 0.24], [197300, 0.32], [250525, 0.35], [626350, 0.37]],
                    married_jointly: [[0, 0.10], [23850, 0.12], [96950, 0.22], [206700, 0.24], [394600, 0.32], [501050, 0.35], [751600, 0.37]],
                    married_separately: [[0, 0.10], [11925, 0.12], [48475, 0.22], [103350, 0.24], [197300, 0.32], [250525, 0.35], [375800, 0.37]],
                    head_of_household: [[0, 0.10], [17000, 0.12], [64850, 0.22], [103350, 0.24], [197300, 0.32], [250500, 0.35], [626350, 0.37]]
                },
                standardDeduction: { single: 15750, married_jointly: 31500, married_separately: 15750, head_of_household: 23625 },
                // 2025 payroll withholding tables (Pub. 15-T) were built before the mid-year law change.
                withholdingStandardDeduction: { single: 15000, married_jointly: 30000, married_separately: 15000, head_of_household: 22500 },
                additional65: { married: 1600, unmarried: 2000 }
            },
            retirement: {
                source: 'IRS Notice 2024-80', verified: VERIFIED,
                deferral: 23500, total415: 70000, catchUp50: 7500, catchUp60to63: 11250,
                rothCatchUpWageThreshold: null, compLimit: 350000, ira: 7000, iraCatchUp: 1000
            },
            hsa: { source: 'IRS Rev. Proc. 2024-25', verified: VERIFIED, self: 4300, family: 8550, catchUp55: 1000 },
            fsa: { source: 'IRS Rev. Proc. 2024-40; IRC §129', verified: VERIFIED, health: 3300, dependentCare: 5000, dependentCareMfs: 2500 },
            fica: { source: 'SSA 2025 COLA fact sheet', verified: VERIFIED, ssWageBase: 176100 },
            credits: { source: 'P.L. 119-21', verified: VERIFIED, childTaxCredit: 2200, refundableChildTaxCredit: 1700, otherDependentCredit: 500 },
            deductions: {
                source: 'P.L. 119-21 (SALT cap, senior deduction)', verified: VERIFIED,
                saltCap: 40000, saltPhaseDownThreshold: 500000, seniorDeduction: 6000,
                nonItemizerCharitable: null, charitableAgiFloor: 0, itemizedLimit37: false
            }
        },

        2026: {
            brackets: {
                source: 'IRS Rev. Proc. 2025-32', verified: VERIFIED,
                rates: {
                    single: [[0, 0.10], [12400, 0.12], [50400, 0.22], [105700, 0.24], [201775, 0.32], [256225, 0.35], [640600, 0.37]],
                    married_jointly: [[0, 0.10], [24800, 0.12], [100800, 0.22], [211400, 0.24], [403550, 0.32], [512450, 0.35], [768700, 0.37]],
                    married_separately: [[0, 0.10], [12400, 0.12], [50400, 0.22], [105700, 0.24], [201775, 0.32], [256225, 0.35], [384350, 0.37]],
                    head_of_household: [[0, 0.10], [17700, 0.12], [67450, 0.22], [105700, 0.24], [201750, 0.32], [256200, 0.35], [640600, 0.37]]
                },
                standardDeduction: { single: 16100, married_jointly: 32200, married_separately: 16100, head_of_household: 24150 },
                additional65: { married: 1650, unmarried: 2050 }
            },
            retirement: {
                source: 'IRS 2026 cost-of-living adjustments (irs.gov COLA table; Notice 2026-66 prior-year column)', verified: VERIFIED,
                deferral: 24500, total415: 72000, catchUp50: 8000, catchUp60to63: 11250,
                rothCatchUpWageThreshold: 150000, compLimit: 360000, ira: 7500, iraCatchUp: 1100
            },
            hsa: { source: 'IRS Rev. Proc. 2025-19', verified: VERIFIED, self: 4400, family: 8750, catchUp55: 1000 },
            fsa: { source: 'IRS Rev. Proc. 2025-32 §.15; IRC §129 as amended by P.L. 119-21', verified: VERIFIED, health: 3400, dependentCare: 7500, dependentCareMfs: 3750 },
            fica: { source: 'SSA 2026 COLA fact sheet', verified: VERIFIED, ssWageBase: 184500 },
            credits: { source: 'IRS Rev. Proc. 2025-32', verified: VERIFIED, childTaxCredit: 2200, refundableChildTaxCredit: 1700, otherDependentCredit: 500 },
            deductions: {
                source: 'P.L. 119-21 (SALT cap +1%/yr through 2029, senior deduction 2025–2028, non-itemizer charitable deduction from 2026)', verified: VERIFIED,
                saltCap: 40400, saltPhaseDownThreshold: 505000, seniorDeduction: 6000,
                nonItemizerCharitable: { single: 1000, married_jointly: 2000 }, charitableAgiFloor: 0.005, itemizedLimit37: true
            }
        },

        2027: {
            brackets: {
                source: 'IRS Rev. Proc. 2026-35 (IR-2026-133, Nov 5 2026)', verified: VERIFIED,
                rates: {
                    single: [[0, 0.10], [12800, 0.12], [52025, 0.22], [109125, 0.24], [208325, 0.32], [264550, 0.35], [661375, 0.37]],
                    married_jointly: [[0, 0.10], [25600, 0.12], [104050, 0.22], [218250, 0.24], [416650, 0.32], [529100, 0.35], [793650, 0.37]],
                    married_separately: [[0, 0.10], [12800, 0.12], [52025, 0.22], [109125, 0.24], [208325, 0.32], [264550, 0.35], [396825, 0.37]],
                    head_of_household: [[0, 0.10], [18250, 0.12], [69650, 0.22], [109100, 0.24], [208300, 0.32], [264550, 0.35], [661350, 0.37]]
                },
                standardDeduction: { single: 16600, married_jointly: 33200, married_separately: 16600, head_of_household: 24925 },
                additional65: { married: 1700, unmarried: 2100 }
            },
            retirement: {
                source: 'IRS Notice 2026-66 (IR-2026-136, Nov 12 2026)', verified: VERIFIED,
                deferral: 25500, total415: 75000, catchUp50: 8500, catchUp60to63: 11750,
                rothCatchUpWageThreshold: 155000, compLimit: 375000, ira: 7500, iraCatchUp: 1100
            },
            hsa: { source: 'IRS Rev. Proc. 2026-24', verified: VERIFIED, self: 4500, family: 9000, catchUp55: 1000 },
            fsa: { source: 'IRS Rev. Proc. 2026-35 §.16; IRC §129', verified: VERIFIED, health: 3500, dependentCare: 7500, dependentCareMfs: 3750 },
            fica: { source: 'SSA 2027 COLA announcement (Oct 14 2026)', verified: VERIFIED, ssWageBase: 192300 },
            credits: { source: 'IRS Rev. Proc. 2026-35', verified: VERIFIED, childTaxCredit: 2300, refundableChildTaxCredit: 1800, otherDependentCredit: 500 },
            deductions: {
                source: 'P.L. 119-21 (statutory amounts: SALT cap and phase-down threshold rise 1%/yr)', verified: VERIFIED,
                saltCap: 40804, saltPhaseDownThreshold: 510050, seniorDeduction: 6000,
                nonItemizerCharitable: { single: 1000, married_jointly: 2000 }, charitableAgiFloor: 0.005, itemizedLimit37: true
            }
        }
    };

    // Statutory amounts that are not indexed each year.
    const CONSTANTS = {
        fica: {
            ssRate: 0.062,
            medicareRate: 0.0145,
            addlMedicareRate: 0.009,
            addlMedicareWithholdingThreshold: 200000,
            addlMedicareThreshold: { single: 200000, married_jointly: 250000, married_separately: 125000, head_of_household: 200000 }
        },
        supplementalWithholding: { rate: 0.22, overMillionRate: 0.37, millionThreshold: 1000000 },
        childTaxCredit: { phaseOutStart: { married_jointly: 400000, other: 200000 }, phaseOutPer1000: 50, refundableEarnedIncomeFloor: 2500, refundableRate: 0.15 },
        salt: { floor: 10000, phaseDownRate: 0.30 },
        seniorDeduction: { age: 65, phaseOutStart: { married_jointly: 150000, other: 75000 }, phaseOutRate: 0.06 },
        esppAnnualLimit: 25000,
        // IRC 6654 / Form 2210: no underpayment penalty if withholding covers 90% of this year's tax,
        // or 100% of last year's (110% when AGI is over $150k, $75k married filing separately), or you owe under $1,000.
        safeHarbor: { currentYearRate: 0.9, highIncomeAgi: 150000, highIncomeRate: 1.1, smallBalance: 1000 },
        ages: { catchUp: 50, superCatchUpFrom: 60, superCatchUpTo: 63, hsaCatchUp: 55, senior: 65 }
    };

    // Generated from the Tax Foundation's 2026 table. Brackets are [over, rate];
    // std = [single, married]; exemption / exemptionCredit = [single, married, per dependent].
    // HoH and married-separate filers use the single schedule (approximation).
    const STATES = {
        year: 2026,
        source: 'Tax Foundation, "State Individual Income Tax Rates and Brackets, 2026"',
        url: 'https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/',
        verified: VERIFIED,
        notes: 'Excludes local income taxes (use the local tax field), phase-outs of state exemptions/credits, and recapture provisions. Washington taxes capital gains only.',
        list: {
            AK: { name: 'Alaska', none: true },
            AL: { name: 'Alabama', single: [[0, 0.02], [500, 0.04], [3000, 0.05]], married: [[0, 0.02], [1000, 0.04], [6000, 0.05]], std: [3000, 8500], exemption: [1500, 3000, 1000], exemptionCredit: [0, 0, 0] },
            AR: { name: 'Arkansas', single: [[0, 0.02], [4600, 0.039]], married: [[0, 0.02], [4600, 0.039]], std: [2470, 4940], exemption: [0, 0, 0], exemptionCredit: [29, 58, 29] },
            AZ: { name: 'Arizona', single: [[0, 0.025]], married: [[0, 0.025]], std: [8350, 16700], exemption: [0, 0, 0], exemptionCredit: [0, 0, 100] },
            CA: { name: 'California', taxesHsa: true, single: [[0, 0.01], [11079, 0.02], [26264, 0.04], [41452, 0.06], [57542, 0.08], [72724, 0.093], [371479, 0.103], [445771, 0.113], [742953, 0.123], [1000000, 0.133]], married: [[0, 0.01], [22158, 0.02], [52528, 0.04], [82904, 0.06], [115084, 0.08], [145448, 0.093], [742958, 0.103], [891542, 0.113], [1000000, 0.123], [1485906, 0.133]], std: [5540, 11080], exemption: [0, 0, 0], exemptionCredit: [153, 306, 153] },
            CO: { name: 'Colorado', single: [[0, 0.044]], married: [[0, 0.044]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            CT: { name: 'Connecticut', single: [[0, 0.02], [10000, 0.045], [50000, 0.055], [100000, 0.06], [200000, 0.065], [250000, 0.069], [500000, 0.0699]], married: [[0, 0.02], [20000, 0.045], [100000, 0.055], [200000, 0.06], [400000, 0.065], [500000, 0.069], [1000000, 0.0699]], std: [0, 0], exemption: [15000, 24000, 0], exemptionCredit: [0, 0, 0] },
            DC: { name: 'District of Columbia', single: [[0, 0.04], [10000, 0.06], [40000, 0.065], [60000, 0.085], [250000, 0.0925], [500000, 0.0975], [1000000, 0.1075]], married: [[0, 0.04], [10000, 0.06], [40000, 0.065], [60000, 0.085], [250000, 0.0925], [500000, 0.0975], [1000000, 0.1075]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            DE: { name: 'Delaware', single: [[2000, 0.022], [5000, 0.039], [10000, 0.048], [20000, 0.052], [25000, 0.0555], [60000, 0.066]], married: [[2000, 0.022], [5000, 0.039], [10000, 0.048], [20000, 0.052], [25000, 0.0555], [60000, 0.066]], std: [3250, 6500], exemption: [0, 0, 0], exemptionCredit: [110, 220, 110] },
            FL: { name: 'Florida', none: true },
            GA: { name: 'Georgia', single: [[0, 0.0519]], married: [[0, 0.0519]], std: [12000, 24000], exemption: [0, 0, 4000], exemptionCredit: [0, 0, 0] },
            HI: { name: 'Hawaii', single: [[0, 0.014], [9600, 0.032], [14400, 0.055], [19200, 0.064], [24000, 0.068], [36000, 0.072], [48000, 0.076], [125000, 0.079], [175000, 0.0825], [225000, 0.09], [275000, 0.1], [325000, 0.11]], married: [[0, 0.014], [19200, 0.032], [28800, 0.055], [38400, 0.064], [48000, 0.068], [72000, 0.072], [96000, 0.076], [250000, 0.079], [350000, 0.0825], [450000, 0.09], [550000, 0.1], [650000, 0.11]], std: [4400, 8800], exemption: [1144, 2288, 1144], exemptionCredit: [0, 0, 0] },
            IA: { name: 'Iowa', single: [[0, 0.038]], married: [[0, 0.038]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [40, 80, 40] },
            ID: { name: 'Idaho', single: [[4811, 0.053]], married: [[9622, 0.053]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            IL: { name: 'Illinois', single: [[0, 0.0495]], married: [[0, 0.0495]], std: [0, 0], exemption: [2925, 5850, 2925], exemptionCredit: [0, 0, 0] },
            IN: { name: 'Indiana', single: [[0, 0.0295]], married: [[0, 0.0295]], std: [0, 0], exemption: [1000, 2000, 1000], exemptionCredit: [0, 0, 0] },
            KS: { name: 'Kansas', single: [[0, 0.052], [23000, 0.0558]], married: [[0, 0.052], [46000, 0.0558]], std: [3605, 8240], exemption: [9160, 18320, 2320], exemptionCredit: [0, 0, 0] },
            KY: { name: 'Kentucky', single: [[0, 0.035]], married: [[0, 0.035]], std: [3360, 3360], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            LA: { name: 'Louisiana', single: [[0, 0.03]], married: [[0, 0.03]], std: [12875, 25750], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            MA: { name: 'Massachusetts', single: [[0, 0.05], [1083150, 0.09]], married: [[0, 0.05], [1083150, 0.09]], std: [0, 0], exemption: [4400, 8800, 1000], exemptionCredit: [0, 0, 0] },
            MD: { name: 'Maryland', single: [[0, 0.02], [1000, 0.03], [2000, 0.04], [3000, 0.0475], [100000, 0.05], [125000, 0.0525], [150000, 0.055], [250000, 0.0575], [500000, 0.0625], [1000000, 0.065]], married: [[0, 0.02], [1000, 0.03], [2000, 0.04], [3000, 0.0475], [150000, 0.05], [175000, 0.0525], [225000, 0.055], [300000, 0.0575], [600000, 0.0625], [1200000, 0.065]], std: [3350, 6700], exemption: [3200, 6400, 3200], exemptionCredit: [0, 0, 0] },
            ME: { name: 'Maine', single: [[0, 0.058], [27399, 0.0675], [64849, 0.0715]], married: [[0, 0.058], [54849, 0.0675], [129749, 0.0715]], std: [8350, 16700], exemption: [5300, 10600, 0], exemptionCredit: [0, 0, 305] },
            MI: { name: 'Michigan', single: [[0, 0.0425]], married: [[0, 0.0425]], std: [0, 0], exemption: [5900, 11800, 5900], exemptionCredit: [0, 0, 0] },
            MN: { name: 'Minnesota', single: [[0, 0.0535], [33310, 0.068], [109430, 0.0785], [203150, 0.0985]], married: [[0, 0.0535], [48700, 0.068], [193480, 0.0785], [337930, 0.0985]], std: [15300, 30600], exemption: [0, 0, 5300], exemptionCredit: [0, 0, 0] },
            MO: { name: 'Missouri', single: [[1348, 0.02], [2696, 0.025], [4044, 0.03], [5392, 0.035], [6740, 0.04], [8088, 0.045], [9436, 0.047]], married: [[1348, 0.02], [2696, 0.025], [4044, 0.03], [5392, 0.035], [6740, 0.04], [8088, 0.045], [9436, 0.047]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            MS: { name: 'Mississippi', single: [[10000, 0.04]], married: [[10000, 0.04]], std: [2300, 4600], exemption: [6000, 12000, 1500], exemptionCredit: [0, 0, 0] },
            MT: { name: 'Montana', single: [[0, 0.047], [47500, 0.0565]], married: [[0, 0.047], [95000, 0.0565]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            NC: { name: 'North Carolina', single: [[0, 0.0399]], married: [[0, 0.0399]], std: [12750, 25500], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            ND: { name: 'North Dakota', single: [[48475, 0.0195], [244825, 0.025]], married: [[80975, 0.0195], [298075, 0.025]], std: [16100, 32200], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            NE: { name: 'Nebraska', single: [[0, 0.0246], [4130, 0.0351], [24760, 0.0455]], married: [[0, 0.0246], [8250, 0.0351], [49530, 0.0455]], std: [8850, 17700], exemption: [0, 0, 0], exemptionCredit: [176, 352, 176] },
            NH: { name: 'New Hampshire', none: true },
            NJ: { name: 'New Jersey', taxesHsa: true, single: [[0, 0.014], [20000, 0.0175], [35000, 0.035], [40000, 0.0553], [75000, 0.0637], [500000, 0.0897], [1000000, 0.1075]], married: [[0, 0.014], [20000, 0.0175], [50000, 0.0245], [70000, 0.035], [80000, 0.0553], [150000, 0.0637], [500000, 0.0897], [1000000, 0.1075]], std: [0, 0], exemption: [1000, 2000, 1500], exemptionCredit: [0, 0, 0] },
            NM: { name: 'New Mexico', single: [[0, 0.015], [5500, 0.032], [16500, 0.043], [33500, 0.047], [66500, 0.049], [210000, 0.059]], married: [[0, 0.015], [8000, 0.032], [25000, 0.043], [50000, 0.047], [100000, 0.049], [315000, 0.059]], std: [16100, 32200], exemption: [0, 0, 4000], exemptionCredit: [0, 0, 0] },
            NV: { name: 'Nevada', none: true },
            NY: { name: 'New York', single: [[0, 0.039], [8500, 0.044], [11700, 0.0515], [13900, 0.054], [80650, 0.059], [215400, 0.0685], [1077550, 0.0965], [5000000, 0.103], [25000000, 0.109]], married: [[0, 0.039], [17150, 0.044], [23600, 0.0515], [27900, 0.054], [161550, 0.059], [323200, 0.0685], [2155350, 0.0965], [5000000, 0.103], [25000000, 0.109]], std: [8000, 16050], exemption: [0, 0, 1000], exemptionCredit: [0, 0, 0] },
            OH: { name: 'Ohio', single: [[26050, 0.0275]], married: [[26050, 0.0275]], std: [0, 0], exemption: [2400, 4800, 2400], exemptionCredit: [0, 0, 0] },
            OK: { name: 'Oklahoma', single: [[3750, 0.025], [4900, 0.035], [7200, 0.045]], married: [[7500, 0.025], [9800, 0.035], [14400, 0.045]], std: [6350, 12700], exemption: [1000, 2000, 1000], exemptionCredit: [0, 0, 0] },
            OR: { name: 'Oregon', single: [[0, 0.0475], [4550, 0.0675], [11400, 0.0875], [125000, 0.099]], married: [[0, 0.0475], [9100, 0.0675], [22800, 0.0875], [250000, 0.099]], std: [2910, 5820], exemption: [0, 0, 0], exemptionCredit: [256, 512, 256] },
            PA: { name: 'Pennsylvania', taxes401k: true, single: [[0, 0.0307]], married: [[0, 0.0307]], std: [0, 0], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            RI: { name: 'Rhode Island', single: [[0, 0.0375], [82050, 0.0475], [186450, 0.0599]], married: [[0, 0.0375], [82050, 0.0475], [186450, 0.0599]], std: [11200, 22400], exemption: [5250, 10500, 5250], exemptionCredit: [0, 0, 0] },
            SC: { name: 'South Carolina', single: [[0, 0], [3640, 0.03], [18230, 0.06]], married: [[0, 0], [3640, 0.03], [18230, 0.06]], std: [8350, 16700], exemption: [0, 0, 4930], exemptionCredit: [0, 0, 0] },
            SD: { name: 'South Dakota', none: true },
            TN: { name: 'Tennessee', none: true },
            TX: { name: 'Texas', none: true },
            UT: { name: 'Utah', single: [[0, 0.045]], married: [[0, 0.045]], std: [0, 0], exemption: [0, 0, 0], exemptionCredit: [0, 0, 0] },
            VA: { name: 'Virginia', single: [[0, 0.02], [3000, 0.03], [5000, 0.05], [17000, 0.0575]], married: [[0, 0.02], [3000, 0.03], [5000, 0.05], [17000, 0.0575]], std: [8750, 17500], exemption: [930, 1860, 930], exemptionCredit: [0, 0, 0] },
            VT: { name: 'Vermont', single: [[0, 0.0335], [49400, 0.066], [119700, 0.076], [249700, 0.0875]], married: [[0, 0.0335], [82500, 0.066], [199450, 0.076], [304000, 0.0875]], std: [7650, 15300], exemption: [5300, 10600, 5300], exemptionCredit: [0, 0, 0] },
            WA: { name: 'Washington', none: true },
            WI: { name: 'Wisconsin', single: [[0, 0.035], [15110, 0.044], [51950, 0.053], [332720, 0.0765]], married: [[0, 0.035], [20150, 0.044], [69260, 0.053], [443630, 0.0765]], std: [13960, 25840], exemption: [700, 1400, 700], exemptionCredit: [0, 0, 0] },
            WV: { name: 'West Virginia', single: [[0, 0.0222], [10000, 0.0296], [25000, 0.0333], [40000, 0.0444], [60000, 0.0482]], married: [[0, 0.0222], [10000, 0.0296], [25000, 0.0333], [40000, 0.0444], [60000, 0.0482]], std: [0, 0], exemption: [2000, 4000, 2000], exemptionCredit: [0, 0, 0] },
            WY: { name: 'Wyoming', none: true }
        }
    };

    // Employee-paid state payroll programs. `rateByYear` is the employee rate.
    const STATE_PAYROLL = {
        WA: [
            {
                id: 'waCares', label: 'WA Cares Fund (LTC)', basis: 'gross', capToSsWageBase: false, optOutField: 'waCaresExempt',
                rateByYear: { 2023: 0.0058 }, source: 'RCW 50B.04.080 (0.58% of all wages)', verified: VERIFIED
            },
            {
                id: 'waPfml', label: 'WA Paid Family & Medical Leave', basis: 'gross', capToSsWageBase: true, optOutField: 'paidLeaveEmployerPaid',
                rateByYear: { 2024: 0.0074 * 0.7143, 2025: 0.0092 * 0.7143, 2026: 0.0113 * 0.7143, 2027: 0.012 * 0.707 },
                source: 'paidleave.wa.gov — 2027: 1.2% total, employees pay 70.7%. 2024–2026 employee share approximated at 71.43%.',
                verified: VERIFIED
            }
        ],
        CA: [
            {
                id: 'caSdi', label: 'CA State Disability Insurance (SDI)', basis: 'fica', capToSsWageBase: false, optOutField: 'paidLeaveEmployerPaid',
                rateByYear: { 2024: 0.011, 2025: 0.012, 2026: 0.013, 2027: 0.014 },
                source: 'EDD — 2027 rate 1.4%, no wage ceiling since 2024', verified: VERIFIED
            }
        ]
    };

    function availableYears() {
        return Object.keys(FEDERAL).map(Number).sort((a, b) => a - b);
    }

    function resolveYear(year) {
        const years = availableYears();
        const out = { year, sectionYears: {}, estimatedSections: [] };
        for (const section of SECTIONS) {
            let found = null;
            for (let i = years.length - 1; i >= 0; i--) {
                if (years[i] <= year && FEDERAL[years[i]][section]) { found = years[i]; break; }
            }
            if (found === null) found = years.find(y => FEDERAL[y][section]);
            out[section] = FEDERAL[found][section];
            out.sectionYears[section] = found;
            if (found !== year) out.estimatedSections.push(section);
        }
        return out;
    }

    function rateForYear(rateByYear, year) {
        const ys = Object.keys(rateByYear).map(Number).sort((a, b) => a - b);
        let pick = null;
        for (const y of ys) if (y <= year) pick = y;
        if (pick === null) return { rate: 0, year: null, estimated: false };
        return { rate: rateByYear[pick], year: pick, estimated: pick !== year && year > ys[ys.length - 1] };
    }

    function statePrograms(stateCode, year, opts) {
        const list = STATE_PAYROLL[stateCode] || [];
        return list
            .filter(p => !(p.optOutField && opts && opts[p.optOutField]))
            .map(p => {
                const r = rateForYear(p.rateByYear, year);
                return { id: p.id, label: p.label, basis: p.basis, capToSsWageBase: p.capToSsWageBase, rate: r.rate, rateYear: r.year, estimated: r.estimated, source: p.source };
            })
            .filter(p => p.rate > 0);
    }

    // What the "is the data current?" banner and the GitHub check rely on.
    function freshness(today) {
        const now = today || new Date();
        const thisYear = now.getFullYear();
        const years = availableYears();
        const latest = years[years.length - 1];
        const nextYear = thisYear + 1;
        const next = FEDERAL[nextYear] || {};
        const missingNext = SECTIONS.filter(s => !next[s]);
        const current = FEDERAL[thisYear] || {};
        const missingCurrent = SECTIONS.filter(s => !current[s]);
        // IRS/SSA publish next-year figures between May (HSA) and mid-November.
        const announcementSeason = now.getMonth() >= 9;
        return { thisYear, nextYear, latest, missingNext, missingCurrent, announcementSeason };
    }

    root.TAX_DATA = { VERIFIED, SECTIONS, FEDERAL, CONSTANTS, STATES, STATE_PAYROLL, availableYears, resolveYear, statePrograms, rateForYear, freshness };
})(typeof globalThis !== 'undefined' ? globalThis : this);
