'use strict';

// reg.exe exits with code 1 both when a value is missing and when Windows
// refuses access. The message is the only way to tell them apart; match the
// "not found" text in the languages Windows ships reg.exe in.
const MISSING_PATTERNS = [
  /unable to find the specified registry key or value/i,
  /specified registry key or value was not found/i,
  /no se pudo encontrar la clave o el valor del registro/i,
  /no se encuentra la clave o el valor del registro/i,
  /n'a pas pu trouver la clé ou la valeur du registre/i,
  /konnte der angegebene registrierungsschlüssel oder -wert nicht finden/i,
  /não foi possível encontrar a chave ou o valor do registro/i,
  /impossibile trovare la chiave o il valore di registro/i,
  /kan de opgegeven registersleutel of -waarde niet vinden/i,
  /nie można znaleźć określonego klucza lub wartości rejestru/i,
];

function isMissingRegistryValue(result) {
  if (!result || result.ok) return false;
  const output = `${result.stderr || ''}\n${result.stdout || ''}`;
  return MISSING_PATTERNS.some((pattern) => pattern.test(output));
}

module.exports = { isMissingRegistryValue };
