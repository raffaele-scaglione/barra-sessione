# barra-sessione

Mod di Claude Code: una riga di stato in italiano sopra la casella dei messaggi.

- **Cache**: tempo stimato prima che scada (1 ora con abbonamento sotto i limiti, 5 minuti con chiave API o oltre il limite). Verde, gialla quando manca poco, rossa quando è scaduta.
- **Contesto**: token occupati e percentuale della finestra intera del modello (es. «29% di 1M»). La compattazione automatica parte prima: per quanto manca a quella, vedi `/context`.
- **Limiti** delle 5 ore e della settimana, in percentuale, con il tempo al rinnovo.
- **Token totali** della sessione e costo a prezzi API.
- **Handoff**: scrive un riassunto della sessione, pulisce la chat e lo mette nella casella come bozza.
- **Replay**: compare solo se è installato replay-theater, e apre `/replay`.
- Comando **/token**: lo stesso riepilogo per esteso.

## Installazione

Da un terminale, nel prompt di Claude Code:

```
/plugin install barra-sessione --marketplace raffaele-scaglione/barra-sessione
```

Rispondi `y` a "Add marketplace?" e scegli lo scope *user* con Invio.

Da shell:

```
claude plugin install barra-sessione --marketplace raffaele-scaglione/barra-sessione
```

Nell'app desktop (dove `/plugin` non funziona): clicca **+** accanto alla casella dei messaggi → **Plugins** → **Add marketplace** con `raffaele-scaglione/barra-sessione` → **Add plugin**.

La barra si disegna su terminale e app desktop.
