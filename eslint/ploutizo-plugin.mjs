import inputGroupStructure from './rules/input-group-structure.js';
import noDirectErrorToast from './rules/no-direct-error-toast.js';
import noHtmlEntities from './rules/no-html-entities.js';
import noImportThenExport from './rules/no-import-then-export.js';
import noInlineColours from './rules/no-inline-colours.js';
import noInlineOrgFilter from './rules/no-inline-org-filter.js';
import noLinkAsButton from './rules/no-link-as-button.js';
import noRawControls from './rules/no-raw-controls.js';
import onlyArrowFunctions from './rules/only-arrow-functions.js';
import requireDisableReason from './rules/require-disable-reason.js';

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'input-group-structure': inputGroupStructure,
    'no-direct-error-toast': noDirectErrorToast,
    'no-html-entities': noHtmlEntities,
    'no-import-then-export': noImportThenExport,
    'no-inline-colours': noInlineColours,
    'no-inline-org-filter': noInlineOrgFilter,
    'no-link-as-button': noLinkAsButton,
    'no-raw-controls': noRawControls,
    'only-arrow-functions': onlyArrowFunctions,
    'require-disable-reason': requireDisableReason,
  },
};
