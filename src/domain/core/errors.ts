/** Erreurs du domaine : elles signalent une violation d'invariant, jamais un aléa. */

export class DomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DomainError'
  }
}

/** Une règle métier est violée (capacité, exclusivité, cohérence d'un état). */
export class InvariantError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvariantError'
  }
}

/** Une transition d'état non prévue par la machine à états a été demandée. */
export class IllegalTransitionError extends DomainError {
  constructor(entity: string, from: string, to: string) {
    super(`Transition interdite pour ${entity} : ${from} → ${to}`)
    this.name = 'IllegalTransitionError'
  }
}
