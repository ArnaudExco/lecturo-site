// Petit helper fetch commun (gère cookies de session + erreurs)
async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* réponse vide */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const API = {
  get: (path) => api(path),
  post: (path, body) => api(path, { method: "POST", body: JSON.stringify(body || {}) }),
};

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) +
    " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function statusLabel(status) {
  const map = {
    actif: "Actif", reussi: "Réussi", echoue: "Échoué", expire: "Expiré", archive: "Archivé",
    en_cours: "En cours", interrompu: "Interrompu", abandonne: "Abandonné", termine: "Terminé",
    non_commence: "Non commencé",
  };
  return map[status] || status;
}
function statusPillClass(status) {
  if (["reussi", "actif"].includes(status)) return "pill-reussi";
  if (["echoue", "abandonne"].includes(status)) return "pill-echoue";
  if (["en_cours", "interrompu"].includes(status)) return "pill-encours";
  return "pill-neutral";
}
