import katex, { type TrustContext } from 'katex';

export const allowFormulaSemanticClass = (context: TrustContext) => context.command === '\\htmlClass';

export function renderFormulaMarkup(formula: string, decorated: string, inline: boolean) {
  try {
    return katex.renderToString(decorated, {
      displayMode: !inline,
      errorColor: '#b42318',
      output: 'html',
      throwOnError: true,
      strict: 'ignore',
      trust: allowFormulaSemanticClass
    });
  } catch {
    return katex.renderToString(formula, {
      displayMode: !inline,
      errorColor: '#b42318',
      output: 'html',
      throwOnError: false
    });
  }
}
