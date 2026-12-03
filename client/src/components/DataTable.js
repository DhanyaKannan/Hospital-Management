import React from 'react';
import Loader from './Loader';
import EmptyState from './EmptyState';
import './DataTable.css';

const DataTable = ({
  columns,
  data = [],
  loading = false,
  rowKey = '_id',
  onRowClick = null,
  emptyTitle = 'No records found',
  emptyDescription = '',
  pagination = null,
  onPageChange = null,
}) => {
  if (loading) {
    return (
      <div className="datatable-loading">
        <Loader variant="skeleton" rows={5} />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const page = pagination?.page || 1;
  const pages = pagination?.pages || 1;
  const total = pagination?.total ?? data.length;

  return (
    <div className="datatable-wrapper">
      <div className="datatable-scroll">
        <table className="datatable">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} style={col.width ? { width: col.width } : undefined}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, idx) => {
              const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey] || idx;
              return (
                <tr
                  key={key}
                  className={onRowClick ? 'datatable-row-clickable' : ''}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((col) => (
                    <td key={col.key} data-label={col.header}>
                      {col.render ? col.render(row) : row[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pagination && pages > 1 && onPageChange && (
        <div className="datatable-pagination">
          <span className="datatable-page-info">
            Page <strong>{page}</strong> of <strong>{pages}</strong> ({total} total)
          </span>
          <div className="datatable-page-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page >= pages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataTable;
