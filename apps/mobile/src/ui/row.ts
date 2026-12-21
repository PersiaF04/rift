export type RowStatus = 'ready' | 'loading' | 'error';

export type RowView = {
  title: string;
  detail?: string;
  statusText?: string;
  label: string;
  role: 'text' | 'alert';
  interactive: boolean;
  borderWeight: 'thin' | 'thick';
};

// Every row spells out its state in words and varies border weight on error,
// so state never rests on colour or a skeleton bar alone.
export function describeRow(input: {
  title: string;
  subtitle?: string;
  trailingLabel?: string;
  status?: RowStatus;
  interactive?: boolean;
}): RowView {
  const status = input.status ?? 'ready';
  if (status === 'loading') {
    return {
      title: input.title,
      statusText: 'Loading',
      label: `${input.title}, loading`,
      role: 'text',
      interactive: false,
      borderWeight: 'thin',
    };
  }
  if (status === 'error') {
    const detail = input.subtitle ?? "Couldn't load this item.";
    return {
      title: input.title,
      detail,
      statusText: 'Error',
      label: `${input.title}, error. ${detail}`,
      role: 'alert',
      interactive: false,
      borderWeight: 'thick',
    };
  }
  const parts = [input.title, input.subtitle, input.trailingLabel].filter(Boolean);
  return {
    title: input.title,
    detail: input.subtitle,
    label: parts.join('. '),
    role: 'text',
    interactive: Boolean(input.interactive),
    borderWeight: 'thin',
  };
}
