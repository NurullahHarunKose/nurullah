const DEFAULTS = {
  financingAmount: 1000000,
  bookFee: 175000,
  totalMonths: 60,
  targetPercent: 45,
  fundRate: 2.6,
  ownCash: 300000,
  familyLoan: 250000,
  deductBookFee: true,
  afterMonth7Mode: "spread",
};

const el = (id) => document.getElementById(id);

const formatTL = (value) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0,
  }).format(value);

const parseCurrency = (val) => {
  const digits = String(val || "").replace(/\D/g, "");
  return digits ? Number(digits) : 0;
};

const formatInputNumber = (num) =>
  new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(num);

function getInputs() {
  return {
    financingAmount: Math.max(0, parseCurrency(el("financingAmount").value)),
    bookFee: Math.max(0, parseCurrency(el("bookFee").value)),
    totalMonths: Math.max(7, Number(el("totalMonths").value) || 60),
    targetPercent: Math.min(99, Math.max(1, Number(el("targetPercent").value) || 45)),
    fundRate: Math.max(0, Number(el("fundRate").value) || 0) / 100,
    ownCash: Math.max(0, parseCurrency(el("ownCash").value)),
    familyLoan: Math.max(0, parseCurrency(el("familyLoan").value)),
    deductBookFee: el("deductBookFee").checked,
    afterMonth7Mode: el("afterMonth7Mode").value,
  };
}

function calculate() {
  const inp = getInputs();
  const rows = [];

  const monthlyInstallment = inp.financingAmount / inp.totalMonths;
  let fundBalance = inp.deductBookFee ? inp.ownCash - inp.bookFee : inp.ownCash;

  rows.push({
    month: 0,
    label: inp.deductBookFee
      ? "Başlangıç (Defter parası düşüldü)"
      : "Başlangıç (Defter parası hariç)",
    startBalance: inp.ownCash,
    profit: 0,
    installment: inp.deductBookFee ? inp.bookFee : 0,
    netDiff: -(inp.deductBookFee ? inp.bookFee : 0),
    balance: fundBalance,
    status: fundBalance >= 0 ? "ok" : "bad",
    statusText: fundBalance >= 0 ? "Fona Aktarıldı" : "Nakit Yetersiz",
    milestone: true,
  });

  // İlk 6 ay: Taksit ödenir, kalan para fonda %2,6 getiri sağlar
  for (let m = 1; m <= 6; m++) {
    const startBalance = fundBalance;
    fundBalance -= monthlyInstallment;
    const profit = fundBalance > 0 ? fundBalance * inp.fundRate : 0;
    fundBalance += profit;

    rows.push({
      month: m,
      label: "İlk 6 Ay Taksit + Fon",
      startBalance,
      profit,
      installment: monthlyInstallment,
      netDiff: profit - monthlyInstallment,
      balance: fundBalance,
      status: fundBalance >= 0 ? "ok" : "bad",
      statusText: fundBalance >= 0 ? "Karşılanıyor" : "Eksiye Düştü",
      milestone: false,
    });
  }

  // 7. ay başı: %45 tamamlama hesabı
  const targetTotalPaid = inp.financingAmount * (inp.targetPercent / 100);
  const paidFirst6 = monthlyInstallment * 6;
  const month7Needed = Math.max(0, targetTotalPaid - paidFirst6);

  const startBalance7 = fundBalance;
  const availableAtMonth7 = fundBalance + inp.familyLoan;
  const month7Shortfall = Math.max(0, month7Needed - availableAtMonth7);
  const usedFromFamily = Math.min(
    inp.familyLoan,
    Math.max(0, month7Needed - fundBalance)
  );
  const leftoverAfterPay = availableAtMonth7 - month7Needed;

  // Fuzulev toplu parayı verir -> Önce aile borcu ödenir -> Kalan fona konur
  const netToFund = leftoverAfterPay + inp.financingAmount - inp.familyLoan;
  fundBalance = netToFund;

  rows.push({
    month: "7 (Başı)",
    label: "%45 Tamamlama + Toplu Para - Aile Borcu",
    startBalance: startBalance7,
    profit: 0,
    installment: month7Needed,
    netDiff: netToFund - startBalance7,
    balance: fundBalance,
    status: month7Shortfall > 0 ? "bad" : "ok",
    statusText: month7Shortfall > 0 ? "Aile Borcu Yetersiz" : "Toplu Para Fonda",
    milestone: true,
  });

  // 7. aydan sonra kalan 53 ay (8. - 60. ay)
  const remainingDebt = Math.max(0, inp.financingAmount - targetTotalPaid);
  let remainingMonths = Math.max(1, inp.totalMonths - 7);
  let afterInstallment = remainingDebt / remainingMonths;

  if (inp.afterMonth7Mode === "fixed") {
    afterInstallment = monthlyInstallment;
    remainingMonths = Math.ceil(remainingDebt / afterInstallment);
  }

  let firstMonth7Profit = 0;
  let paidSoFarAfter7 = 0;

  for (let i = 1; i <= remainingMonths; i++) {
    const currentMonth = 7 + i;
    const currentInstallment =
      i === remainingMonths
        ? Math.max(0, remainingDebt - paidSoFarAfter7)
        : afterInstallment;
    paidSoFarAfter7 += currentInstallment;

    const startBalance = fundBalance;
    const profit = fundBalance > 0 ? fundBalance * inp.fundRate : 0;
    if (i === 1) firstMonth7Profit = profit;

    fundBalance = fundBalance + profit - currentInstallment;

    let status = "ok";
    let statusText = "Getiri Yeterli";
    if (fundBalance < 0) {
      status = "bad";
      statusText = "Fon Tükendi";
    } else if (profit < currentInstallment) {
      status = "warn";
      statusText = "Ana Paradan Yiyor";
    }

    rows.push({
      month: currentMonth,
      label: "Fon Getirisi - Kalan Taksit",
      startBalance,
      profit,
      installment: currentInstallment,
      netDiff: profit - currentInstallment,
      balance: fundBalance,
      status,
      statusText,
      milestone: false,
    });
  }

  renderResults({
    inp,
    monthlyInstallment,
    paidFirst6,
    month7Needed,
    month7Shortfall,
    usedFromFamily,
    netToFund,
    firstMonth7Profit,
    afterInstallment,
    remainingMonths,
    finalBalance: fundBalance,
    rows,
  });
}

function renderResults(data) {
  const {
    inp,
    monthlyInstallment,
    paidFirst6,
    month7Needed,
    month7Shortfall,
    usedFromFamily,
    netToFund,
    firstMonth7Profit,
    afterInstallment,
    remainingMonths,
    finalBalance,
    rows,
  } = data;

  // KPIs
  el("kpiMonthlyInstallment").textContent = formatTL(monthlyInstallment);
  el("kpiFirst6Total").textContent = `İlk 6 ay toplam: ${formatTL(paidFirst6)}`;

  el("kpiMonth7Needed").textContent = formatTL(month7Needed);
  el("kpiMonth7Gap").textContent =
    month7Shortfall > 0
      ? `Eksik: ${formatTL(month7Shortfall)}`
      : "Kendi paran + aile borcu yeterli";

  el("kpiUsedFamilyLoan").textContent = formatTL(usedFromFamily);
  const unusedFamily = Math.max(0, inp.familyLoan - usedFromFamily);
  el("kpiUsedFamilySub").textContent =
    month7Shortfall > 0
      ? `Tamamı kullanıldı (Eksik: ${formatTL(month7Shortfall)})`
      : `Kalan kullanılmayan: ${formatTL(unusedFamily)}`;

  el("kpiNetToFund").textContent = formatTL(netToFund);
  el("kpiFirstFundProfit").textContent = formatTL(firstMonth7Profit);

  const coversInstallment = firstMonth7Profit >= afterInstallment;
  el("kpiCoverageRatio").textContent = coversInstallment
    ? `Taksiti karşılıyor (+${formatTL(firstMonth7Profit - afterInstallment)})`
    : `Taksitten ${formatTL(afterInstallment - firstMonth7Profit)} az`;

  el("kpiFinalBalance").textContent = formatTL(finalBalance);
  el("kpiFinalMonthInfo").textContent = `${7 + remainingMonths}. ay sonu net bakiye`;

  el("kpiAfterInstallment").textContent = formatTL(afterInstallment);
  el("kpiRemainingMonths").textContent = `${remainingMonths} ay boyunca`;

  el("tableBadge").textContent = `${7 + remainingMonths} Ay`;

  // Status Banner
  const banner = el("statusBanner");
  if (month7Shortfall > 0) {
    banner.className = "status-banner bad";
    banner.textContent = `7. ayda %${inp.targetPercent} tamamlama için ${formatTL(
      month7Shortfall
    )} eksik kalıyor. Aile borcunu veya kendi paranızı artırmanız gerekir.`;
  } else if (finalBalance >= 0 && coversInstallment) {
    banner.className = "status-banner ok";
    banner.textContent = `Harika! Fon getirisi aylık taksitleri fazlasıyla karşılıyor. Vade sonunda elinizde ${formatTL(
      finalBalance
    )} kalıyor.`;
  } else if (finalBalance >= 0) {
    banner.className = "status-banner warn";
    banner.textContent = `Fon getirisi tek başına taksiti karşılamıyor (ana paradan yiyor) ama vade sonuna kadar yetiyor. Kalan: ${formatTL(
      finalBalance
    )}.`;
  } else {
    banner.className = "status-banner bad";
    banner.textContent = `Dikkat: Fon vade sonuna kadar taksitleri karşılamaya yetmiyor (${formatTL(
      finalBalance
    )} açık).`;
  }

  // Summary List
  el("summaryList").innerHTML = `
    <li>Başlangıçta <strong>${formatTL(inp.ownCash)}</strong> kendi paranızdan ${
    inp.deductBookFee ? `<strong>${formatTL(inp.bookFee)}</strong> defter parası düşülerek ` : ""
  }ilk 6 ay taksitleri ödenir ve kalan tutar aylık <strong>%${(inp.fundRate * 100).toFixed(
    1
  )}</strong> fon getirisiyle değerlendirilir.</li>
    <li>7. ay başında toplam <strong>${formatTL(
      inp.financingAmount * (inp.targetPercent / 100)
    )}</strong> (%${inp.targetPercent}) ödemeye ulaşmak için <strong>${formatTL(
    month7Needed
  )}</strong> ara ödeme yapılır. Bunun için aile borcundan <strong>${formatTL(
    usedFromFamily
  )}</strong> kullanılır.</li>
    <li>Fuzulev'den alınan <strong>${formatTL(
      inp.financingAmount
    )}</strong> ile önce <strong>${formatTL(
    inp.familyLoan
  )}</strong> aile borcu kapatılır, ardından <strong>${formatTL(
    netToFund
  )}</strong> fona yatırılır.</li>
  `;

  // Table
  const tbody = el("scheduleBody");
  tbody.innerHTML = rows
    .map(
      (r) => `
      <tr class="${r.milestone ? "milestone" : ""} ${r.balance < 0 ? "negative" : ""}">
        <td>${r.month}</td>
        <td>${r.label}</td>
        <td>${formatTL(r.startBalance)}</td>
        <td>${formatTL(r.profit)}</td>
        <td>${formatTL(r.installment)}</td>
        <td>${r.netDiff >= 0 ? "+" : ""}${formatTL(r.netDiff)}</td>
        <td>${formatTL(r.balance)}</td>
        <td><span class="pill ${r.status}">${r.statusText}</span></td>
      </tr>
    `
    )
    .join("");

  const maxF = findMaxFinancing(inp);
  el("maxFinancingValue").textContent = formatTL(maxF);
  el("maxFinancingValue").dataset.value = maxF;
}

function simulateForAmount(inp, amount) {
  const monthlyInstallment = amount / inp.totalMonths;
  let fundBalance = inp.deductBookFee ? inp.ownCash - inp.bookFee : inp.ownCash;

  for (let m = 1; m <= 6; m++) {
    fundBalance -= monthlyInstallment;
    const profit = fundBalance > 0 ? fundBalance * inp.fundRate : 0;
    fundBalance += profit;
  }

  const targetTotalPaid = amount * (inp.targetPercent / 100);
  const paidFirst6 = monthlyInstallment * 6;
  const month7Needed = Math.max(0, targetTotalPaid - paidFirst6);
  const availableAtMonth7 = fundBalance + inp.familyLoan;
  if (availableAtMonth7 < month7Needed) return false;

  fundBalance = availableAtMonth7 - month7Needed + amount - inp.familyLoan;

  const remainingDebt = Math.max(0, amount - targetTotalPaid);
  let remainingMonths = Math.max(1, inp.totalMonths - 7);
  let afterInstallment = remainingDebt / remainingMonths;

  if (inp.afterMonth7Mode === "fixed") {
    afterInstallment = monthlyInstallment;
    remainingMonths = Math.ceil(remainingDebt / afterInstallment);
  }

  let paidSoFarAfter7 = 0;
  for (let i = 1; i <= remainingMonths; i++) {
    const currentInstallment =
      i === remainingMonths
        ? Math.max(0, remainingDebt - paidSoFarAfter7)
        : afterInstallment;
    paidSoFarAfter7 += currentInstallment;

    const profit = fundBalance > 0 ? fundBalance * inp.fundRate : 0;
    fundBalance = fundBalance + profit - currentInstallment;
    if (fundBalance < 0) return false;
  }

  return true;
}

function findMaxFinancing(inp) {
  let low = 0;
  let high = 50000000;
  for (let i = 0; i < 30; i++) {
    const mid = Math.floor((low + high) / 2);
    if (simulateForAmount(inp, mid)) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return Math.floor(low / 1000) * 1000;
}

function resetDefaults() {
  Object.entries(DEFAULTS).forEach(([key, val]) => {
    const input = el(key);
    if (input.type === "checkbox") {
      input.checked = val;
    } else if (input.classList.contains("currency-input")) {
      input.value = formatInputNumber(val);
    } else {
      input.value = val;
    }
  });
  calculate();
}

document.querySelectorAll(".currency-input").forEach((input) => {
  input.addEventListener("input", () => {
    const num = parseCurrency(input.value);
    input.value = num ? formatInputNumber(num) : "";
    calculate();
  });
});

document.querySelectorAll("input:not(.currency-input), select").forEach((input) => {
  input.addEventListener("input", calculate);
  input.addEventListener("change", calculate);
});

el("resetBtn").addEventListener("click", resetDefaults);

el("applyMaxBtn").addEventListener("click", () => {
  const maxVal = Number(el("maxFinancingValue").dataset.value) || 0;
  if (maxVal > 0) {
    el("financingAmount").value = formatInputNumber(maxVal);
    calculate();
  }
});

calculate();
