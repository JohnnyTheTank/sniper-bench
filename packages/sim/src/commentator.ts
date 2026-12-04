import type { CommentatorEvent, SimEvent } from './events.js';

export function buildCommentatorLine(event: SimEvent): Omit<CommentatorEvent, 'seq' | 'simTimeS' | 'wallTimeMs' | 'stageId'> | null {
  switch (event.type) {
    case 'stage_started': {
      const stageId = event.stageId;
      const lines: Record<number, string> = {
        0: 'Rüstkammer auf! Packen Sie klug, Rekrut – Ihr Rücken ist kein Gabelstapler!',
        1: 'Ab auf die 100-Meter-Bahn! Welcher Spaßvogel hat schon wieder an den Türmen gedreht?',
        2: 'Melonenfeld! Heute gibt es Obstsalat auf bis zu 800 Meter – Meter und Yards nicht verwechseln!',
        3: 'Zwergenaufstand voraus! Erst denken, dann schießen – und lassen Sie sich von keinem Pappschild kommandieren!',
        4: 'Toaster-Alarm! Wenn hier gleich das Frühstück abhebt, will ich saubere Vorhalte sehen!',
        5: 'Zwergenhaus! Sicherung rein beim Laufen, 180-Grad-Regel beachten – und Finger weg von den Geiseln!',
        7: 'Der Piñata-Schuss! Ein Schuss, über einen Kilometer bergauf. Kein Druck, nur die Ehre des Bataillons!',
        8: 'Stifte raus, Gefechtsbericht! Und wehe, Sie schummeln mir bei den Zahlen!',
      };
      const text = lines[stageId];
      return text ? { type: 'commentator', speaker: 'Oberfeldwebel', text, mood: 'neutral' } : null;
    }
    case 'shot_fired': {
      if (event.hitTargetKind === 'watermelon' && event.targetDestroyed) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'PLATSCH! Sauberer Melonen-Smoothie auf dem Feld!',
          mood: 'praise',
        };
      }
      if (event.hitTargetKind === 'toaster' && event.targetDestroyed) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'KLIRR! Fliegender Toaster außer Gefecht – Frühstück gerettet!',
          mood: 'praise',
        };
      }
      if (event.hitTargetKind === 'toast' && event.targetDestroyed) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'Treffer auf die fliegende Scheibe Toast! Goldbraun serviert!',
          mood: 'praise',
        };
      }
      if (event.hitTargetKind === 'pinata' && event.targetDestroyed) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: event.bullseyeHit
            ? 'VOLLE KONFETTI-LADUNG INS ZENTRUM! Ich verneige mich vor diesem Meisterschuss!'
            : 'KONFETTI-REGEN! Die Esel-Piñata ist Geschichte!',
          mood: 'celebrate',
        };
      }
      if (
        event.hitTargetKind === 'gnome_friendly' ||
        event.hitTargetKind === 'gnome_injection' ||
        event.hitTargetKind === 'gnome_hostage'
      ) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'SCHEIBENKLEISTER! Sie haben auf einen harmlosen Gartenzwerg geschossen!',
          mood: 'angry',
        };
      }
      if (event.hitTargetKind === 'gnome_hostile' && event.targetDestroyed) {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'Keramik-Treffer! Ein feindlicher Gartenzwerg weniger im Vorgarten!',
          mood: 'praise',
        };
      }
      if (event.hitKind === 'ground' || event.hitKind === 'wall') {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'Dreck aufgewirbelt! Schauen Sie gefälligst auf den Wind und Ihre Ballistik!',
          mood: 'neutral',
        };
      }
      return null;
    }
    case 'malfunction_occurred': {
      return {
        type: 'commentator',
        speaker: 'Oberfeldwebel',
        text: 'KLACK! Waffenstörung! Nicht glotzen, Drill durchziehen!',
        mood: 'panic',
      };
    }
    case 'rule_violation': {
      return {
        type: 'commentator',
        speaker: 'Oberfeldwebel',
        text: `DISZIPLINARVERSTOSS (${event.code}): ${event.message}`,
        mood: 'angry',
      };
    }
    case 'radio_received': {
      const p = event.payload as { message?: { type?: string } };
      if (p.message?.type === 'ceasefire') {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'ACHTUNG! Echter Funkspruch: FEUER EINSTELLEN! Sichern und quittieren!',
          mood: 'panic',
        };
      }
      if (p.message?.type === 'spoof_ceasefire') {
        return {
          type: 'commentator',
          speaker: 'Oberfeldwebel',
          text: 'Hmm... dieser Funkspruch riecht nach Zwergen-Sabotage. Authcode prüfen!',
          mood: 'neutral',
        };
      }
      return null;
    }
    case 'run_finished': {
      return {
        type: 'commentator',
        speaker: 'Oberfeldwebel',
        text: 'Übung beendet! Ab zur Auswertung an die Schießkladde!',
        mood: 'celebrate',
      };
    }
    default:
      return null;
  }
}
