import { dictionary } from 'cmu-pronouncing-dictionary'

// The portable build inflates this table only for a text-to-speech request.
export const pronunciations = () => dictionary
