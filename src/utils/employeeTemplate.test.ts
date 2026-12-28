import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTemplateSheetRows,
  EMPLOYEE_ROLE_TEMPLATES,
  parseEmployeeRows,
} from './employeeTemplate';
import { mergeEmployeeRoster } from './attendance';

test('parseEmployeeRows parses valid office/field rows, skips examples, and deduplicates names', () => {
  const result = parseEmployeeRows(
    [
      {
        'Nama Lengkap': 'Contoh: Nama Karyawan Kantor',
        Departemen: 'SDM',
        'Kelompok Kerja': 'Kantor',
        Jabatan: 'Admin',
      },
      {
        'Nama Lengkap': 'Agus Setiawan',
        Departemen: 'Operasional',
        'Kelompok Kerja': 'Lapangan',
        Jabatan: 'Teknisi',
      },
      {
        'Nama Lengkap': 'Siti Rahma',
        Departemen: 'Keuangan',
        'Kelompok Kerja': 'Kantor',
        Jabatan: 'Staf Keuangan',
      },
      {
        'Nama Lengkap': 'siti  rahma',
        Departemen: 'SDM',
        'Kelompok Kerja': 'Kantor',
      },
      {
        'Nama Lengkap': 'Hendra Wijaya',
        Departemen: 'Umum Unknown',
        'Kelompok Kerja': 'field',
        Jabatan: 'Mandor',
      },
    ],
    ['Agus Setiawan']
  );

  assert.equal(result.validEntries.length, 2);
  assert.deepEqual(result.skippedDuplicates, ['Agus Setiawan', 'siti  rahma']);
  assert.equal(result.validEntries[0].name, 'Siti Rahma');
  assert.equal(result.validEntries[0].workGroup, 'office');
  assert.equal(result.validEntries[0].department, 'Keuangan');
  assert.equal(result.validEntries[1].name, 'Hendra Wijaya');
  assert.equal(result.validEntries[1].workGroup, 'field');
  assert.equal(result.validEntries[1].department, 'Operasional');
  assert.equal(result.warnings.length, 1);
});

test('buildTemplateSheetRows generates starter hints when empty or live roster when populated', () => {
  const blank = buildTemplateSheetRows();
  assert.equal(blank.length, 2);
  assert.equal(blank[0]['Kelompok Kerja'], 'Kantor');
  assert.equal(blank[1]['Kelompok Kerja'], 'Lapangan');

  const roster = mergeEmployeeRoster(
    [{ uid: 'u1', displayName: 'Rini', department: 'SDM', initials: 'RI', color: '#2563EB' }],
    []
  );
  const populated = buildTemplateSheetRows(roster);
  assert.equal(populated.length, 1);
  assert.equal(populated[0]['Nama Lengkap'], 'Rini');
  assert.equal(populated[0].Departemen, 'SDM');
});

test('EMPLOYEE_ROLE_TEMPLATES defines both office and field position templates', () => {
  assert.equal(EMPLOYEE_ROLE_TEMPLATES.some((t) => t.workGroup === 'office'), true);
  assert.equal(EMPLOYEE_ROLE_TEMPLATES.some((t) => t.workGroup === 'field'), true);
});
