
// Point d'entrée : initialise le CRM avec les données locales

CRM.$('form').onsubmit = e => CRM.docFormType ? CRM.submitDocForm(e) : CRM.submitForm(e);
CRM.$('add').onclick = () => CRM.openForm(CRM.current);
CRM.$('export').onclick = () => CRM.exportCSV();

CRM.$('q').oninput = e => {
  CRM.query = e.target.value.toLowerCase();
  CRM.pg = 0;
  CRM.render();
};

CRM.$('reset').onclick = () => {
  if (confirm('Remettre les données de démonstration ? Toutes les données actuelles seront supprimées.')) {
    CRM.run(() => CRM.resetDB());
  }
};

CRM.$('modal').onclick = e => {
  if (e.target.id === 'modal') CRM.closeForm();
};

const banner = t => {
  const o = document.getElementById('bn');
  if (o) o.remove();

  document.body.insertAdjacentHTML(
    'afterbegin',
    `<div id="bn" style="position:fixed;top:0;left:0;right:0;z-index:99;background:#ef4444;color:#fff;padding:10px;text-align:center;font:14px sans-serif">${t}</div>`
  );
};

window.addEventListener('error', e =>
  banner('⚠️ Erreur JavaScript : ' + e.message)
);

(async () => {
  try {
    await CRM.load();
    // Le bouton « Réinitialiser » (qui remplace tout par des données de démo) n'existe qu'en mode développeur
    if (!CRM.dev) CRM.$('reset').style.display = 'none';
    CRM.render();
    CRM.reminderToast();   // rappels (commandes clients attendues, stock d'alerte) à chaque ouverture
  } catch (e) {
    banner('⚠️ Impossible de charger les données : ' + e.message);
  }
})();
