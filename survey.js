(() => {
  // 各フォームの回答用URLを、それぞれの引用符の間に設定してください。
  const EVALUATION_FORM_URL = "https://forms.gle/QtyjJvFNmZ1vnVDR6"; // 評価用（原則お一人1回まで）
  const SUBMISSION_FORM_URL = "https://forms.gle/eo45rLwyzbt1J9HD9"; // 作品提出用（何回でも）

  function configureForm(prefix, formUrl) {
    if (!formUrl.trim()) return;
    try {
      const url = new URL(formUrl);
      if (url.protocol !== "https:") return;
      const link = document.getElementById(`${prefix}Link`);
      link.href = url.href;
      link.hidden = false;
      document.getElementById(`${prefix}Pending`).hidden = true;
      document.getElementById(`${prefix}Note`).textContent = "Googleフォームが別のタブで開きます。";
    } catch (_) { /* Keep this form pending until a valid URL is configured. */ }
  }
  configureForm("evaluation", EVALUATION_FORM_URL);
  configureForm("submission", SUBMISSION_FORM_URL);
})();
