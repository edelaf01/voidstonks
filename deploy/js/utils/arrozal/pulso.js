export function creaPulso(pasos, cadaMs, { alFallar, pon = setInterval, quita = clearInterval }) {
  let reloj = null;
  const late = () => {
    for (const paso of pasos) {
      try {
        paso();
      } catch (error) {
        alFallar(error, paso);
      }
    }
  };
  return {
    arranca() {
      if (reloj !== null) return;
      reloj = pon(late, cadaMs);
      late();
    },
    para() {
      if (reloj === null) return false;
      quita(reloj);
      reloj = null;
      return true;
    },
  };
}
