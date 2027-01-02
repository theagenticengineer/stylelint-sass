/**
 * Stylelint plugin entry point for `stylelint-sass`.
 *
 * Exports the array of rule definitions that Stylelint loads when the plugin
 * is listed in a configuration's `plugins` field.
 */
import type stylelint from 'stylelint';
import noDebug from './rules/no-debug/index.js';
import noWarn from './rules/no-warn/index.js';

import noImport from './rules/no-import/index.js';
import dollarVariablePattern from './rules/dollar-variable-pattern/index.js';
import atMixinPattern from './rules/at-mixin-pattern/index.js';
import percentPlaceholderPattern from './rules/percent-placeholder-pattern/index.js';
import atFunctionPattern from './rules/at-function-pattern/index.js';
import atExtendNoMissingPlaceholder from './rules/at-extend-no-missing-placeholder/index.js';
import extendsBeforeDeclarations from './rules/extends-before-declarations/index.js';
import mixinsBeforeDeclarations from './rules/mixins-before-declarations/index.js';
import noGlobalFunctionNames from './rules/no-global-function-names/index.js';
import noSlashDivision from './rules/no-slash-division/index.js';
import atUseNoRedundantAlias from './rules/at-use-no-redundant-alias/index.js';
import atIfNoNull from './rules/at-if-no-null/index.js';
import declarationsBeforeNesting from './rules/declarations-before-nesting/index.js';
import atUseNoUnnamespaced from './rules/at-use-no-unnamespaced/index.js';
import noDuplicateMixins from './rules/no-duplicate-mixins/index.js';
import noDuplicateLoadRules from './rules/no-duplicate-load-rules/index.js';
import selectorNoRedundantNestingSelector from './rules/selector-no-redundant-nesting-selector/index.js';
import noDuplicateDollarVariables from './rules/no-duplicate-dollar-variables/index.js';
import selectorNoUnionClassName from './rules/selector-no-union-class-name/index.js';
import dimensionNoNonNumericValues from './rules/dimension-no-non-numeric-values/index.js';
import noColorLiterals from './rules/no-color-literals/index.js';
import operatorNoUnspaced from './rules/operator-no-unspaced/index.js';
import selectorNoAdjacentCompounds from './rules/selector-no-adjacent-compounds/index.js';
import propertyNoUnknown from './rules/property-no-unknown/index.js';
import declarationPropertyValueNoUnknown from './rules/declaration-property-value-no-unknown/index.js';
import declarationNestedPropertiesNoDividedGroups from './rules/declaration-nested-properties-no-divided-groups/index.js';
import declarationBlockNoDuplicateProperties from './rules/declaration-block-no-duplicate-properties/index.js';
import commentNoLoud from './rules/comment-no-loud/index.js';
import declarationNoImportant from './rules/declaration-no-important/index.js';
import selectorNoInvalid from './rules/selector-no-invalid/index.js';
import declarationBlockNoRedundantLonghandProperties from './rules/declaration-block-no-redundant-longhand-properties/index.js';
import functionNoMissingInterpolationInCustomProperty from './rules/function-no-missing-interpolation-in-custom-property/index.js';
import dollarVariableNoMissingInterpolation from './rules/dollar-variable-no-missing-interpolation/index.js';
import doubleSlashCommentInline from './rules/double-slash-comment-inline/index.js';
import doubleSlashCommentWhitespaceInside from './rules/double-slash-comment-whitespace-inside/index.js';
import selectorClassPattern from './rules/selector-class-pattern/index.js';
import selectorNestCombinators from './rules/selector-nest-combinators/index.js';
import atRootNoRedundant from './rules/at-root-no-redundant/index.js';
import atMixinNoRiskyNestingSelector from './rules/at-mixin-no-risky-nesting-selector/index.js';
import atEachKeyValueSingleLine from './rules/at-each-key-value-single-line/index.js';
import functionCalculationNoInterpolation from './rules/function-calculation-no-interpolation/index.js';
import functionDisallowedList from './rules/function-disallowed-list/index.js';
import mapKeysQuotes from './rules/map-keys-quotes/index.js';
import atMixinNamedArguments from './rules/at-mixin-named-arguments/index.js';
import atFunctionNamedArguments from './rules/at-function-named-arguments/index.js';
import dollarVariableDefault from './rules/dollar-variable-default/index.js';
import dollarVariableFirstInBlock from './rules/dollar-variable-first-in-block/index.js';
import dollarVariableNoNamespacedAssignment from './rules/dollar-variable-no-namespaced-assignment/index.js';
import noDollarVariables from './rules/no-dollar-variables/index.js';
import mediaFeatureValueDollarVariable from './rules/media-feature-value-dollar-variable/index.js';
import declarationNestedProperties from './rules/declaration-nested-properties/index.js';
import dollarVariableColonSpaceAfter from './rules/dollar-variable-colon-space-after/index.js';
import dollarVariableColonSpaceBefore from './rules/dollar-variable-colon-space-before/index.js';
import dollarVariableColonNewlineAfter from './rules/dollar-variable-colon-newline-after/index.js';
import atMixinParenthesesSpaceBefore from './rules/at-mixin-parentheses-space-before/index.js';
import atFunctionParenthesesSpaceBefore from './rules/at-function-parentheses-space-before/index.js';
import atElseIfParenthesesSpaceBefore from './rules/at-else-if-parentheses-space-before/index.js';
import atMixinArgumentlessCallParentheses from './rules/at-mixin-argumentless-call-parentheses/index.js';
import atRuleConditionalNoParentheses from './rules/at-rule-conditional-no-parentheses/index.js';
import atElseEmptyLineBefore from './rules/at-else-empty-line-before/index.js';
import dollarVariableEmptyLineBefore from './rules/dollar-variable-empty-line-before/index.js';
import dollarVariableEmptyLineAfter from './rules/dollar-variable-empty-line-after/index.js';
import doubleSlashCommentEmptyLineBefore from './rules/double-slash-comment-empty-line-before/index.js';
import blockNoRedundantNesting from './rules/block-no-redundant-nesting/index.js';
import functionNoUnknown from './rules/function-no-unknown/index.js';
import loadNoPartialLeadingUnderscore from './rules/load-no-partial-leading-underscore/index.js';
import loadPartialExtension from './rules/load-partial-extension/index.js';
import operatorNoNewlineAfter from './rules/operator-no-newline-after/index.js';
import operatorNoNewlineBefore from './rules/operator-no-newline-before/index.js';
import functionQuoteNoQuotedStringsInside from './rules/function-quote-no-quoted-strings-inside/index.js';
import functionUnquoteNoUnquotedStringsInside from './rules/function-unquote-no-unquoted-strings-inside/index.js';
import functionColorChannel from './rules/function-color-channel/index.js';
import dollarVariableNoUndeclaredGlobal from './rules/dollar-variable-no-undeclared-global/index.js';
import dollarVariableNoDuplicateFlags from './rules/dollar-variable-no-duplicate-flags/index.js';
import loadNoPrivateConfiguration from './rules/load-no-private-configuration/index.js';
import functionCallNoStringName from './rules/function-call-no-string-name/index.js';
import functionMetaNoEscapedStringName from './rules/function-meta-no-escaped-string-name/index.js';
import functionNoListSlash from './rules/function-no-list-slash/index.js';
import annotationNoUnknown from './rules/annotation-no-unknown/index.js';
import keyframeDeclarationNoImportant from './rules/keyframe-declaration-no-important/index.js';
import functionIfNoLegacySyntax from './rules/function-if-no-legacy-syntax/index.js';
import functionColorNoCssFilter from './rules/function-color-no-css-filter/index.js';
import selectorNoBogusCombinators from './rules/selector-no-bogus-combinators/index.js';
import noUnusedPrivateMembers from './rules/no-unused-private-members/index.js';
import { withoutEdits } from './utils/editor-edits.js';

const rules: stylelint.Plugin[] = [
  noDebug,
  noWarn,
  noImport,
  dollarVariablePattern,
  atMixinPattern,
  percentPlaceholderPattern,
  atFunctionPattern,
  atExtendNoMissingPlaceholder,
  extendsBeforeDeclarations,
  mixinsBeforeDeclarations,
  noGlobalFunctionNames,
  noSlashDivision,
  atUseNoRedundantAlias,
  atIfNoNull,
  declarationsBeforeNesting,
  atUseNoUnnamespaced,
  noDuplicateMixins,
  noDuplicateLoadRules,
  selectorNoRedundantNestingSelector,
  noDuplicateDollarVariables,
  selectorNoUnionClassName,
  dimensionNoNonNumericValues,
  noColorLiterals,
  operatorNoUnspaced,
  selectorNoAdjacentCompounds,
  propertyNoUnknown,
  declarationPropertyValueNoUnknown,
  declarationNestedPropertiesNoDividedGroups,
  declarationBlockNoDuplicateProperties,
  declarationNoImportant,
  selectorNoInvalid,
  declarationBlockNoRedundantLonghandProperties,
  functionNoMissingInterpolationInCustomProperty,
  dollarVariableNoMissingInterpolation,
  functionNoUnknown,
  loadNoPartialLeadingUnderscore,
  loadPartialExtension,
  operatorNoNewlineAfter,
  operatorNoNewlineBefore,
  functionQuoteNoQuotedStringsInside,
  functionUnquoteNoUnquotedStringsInside,
  functionColorChannel,
  dollarVariableNoUndeclaredGlobal,
  dollarVariableNoDuplicateFlags,
  loadNoPrivateConfiguration,
  functionCallNoStringName,
  selectorNoBogusCombinators,
  functionMetaNoEscapedStringName,
  functionNoListSlash,
  functionIfNoLegacySyntax,
  annotationNoUnknown,
  keyframeDeclarationNoImportant,
  functionColorNoCssFilter,
  noUnusedPrivateMembers,
  commentNoLoud,
  doubleSlashCommentInline,
  doubleSlashCommentWhitespaceInside,
  selectorClassPattern,
  selectorNestCombinators,
  blockNoRedundantNesting,
  atRootNoRedundant,
  atMixinNoRiskyNestingSelector,
  atEachKeyValueSingleLine,
  functionCalculationNoInterpolation,
  functionDisallowedList,
  mapKeysQuotes,
  atMixinNamedArguments,
  atFunctionNamedArguments,
  dollarVariableDefault,
  dollarVariableFirstInBlock,
  dollarVariableNoNamespacedAssignment,
  noDollarVariables,
  mediaFeatureValueDollarVariable,
  declarationNestedProperties,
  dollarVariableColonSpaceAfter,
  dollarVariableColonSpaceBefore,
  dollarVariableColonNewlineAfter,
  atMixinParenthesesSpaceBefore,
  atFunctionParenthesesSpaceBefore,
  atElseIfParenthesesSpaceBefore,
  atMixinArgumentlessCallParentheses,
  atRuleConditionalNoParentheses,
  atElseEmptyLineBefore,
  dollarVariableEmptyLineBefore,
  dollarVariableEmptyLineAfter,
  doubleSlashCommentEmptyLineBefore,
];

export default rules.map(withoutEdits);
