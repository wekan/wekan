import { Mongo } from 'meteor/mongo';
import Cards from '/models/cards';
import { createdAtAutoValue, modifiedAtAutoValue } from '/models/lib/schemaTimestamps';
const { OPENPROJECT_WEIGHT_PATTERN } = require('/models/lib/openProjectVersions');
const { SimpleSchema } = require('/imports/simpleSchema');

const CustomFields = new Mongo.Collection('customFields');

/**
 * A custom field on a card in the board
 */
CustomFields.attachSchema(
  new SimpleSchema({
    boardIds: {
      /**
       * the ID of the board
       */
      type: Array,
    },
    'boardIds.$': {
      type: String,
    },
    name: {
      /**
       * name of the custom field
       */
      type: String,
    },
    type: {
      /**
       * type of the custom field
       */
      type: String,
      allowedValues: [
        'text',
        'number',
        'date',
        'dropdown',
        'dropdownMultiSelect',
        'checkbox',
        'currency',
        'stringtemplate',
      ],
    },
    settings: {
      /**
       * settings of the custom field
       */
      type: Object,
    },
    'settings.jiraDateOnly': { type: Boolean, optional: true },
    'settings.jiraCascade': { type: Boolean, optional: true },
    'settings.jiraProject': { type: Boolean, optional: true },
    'settings.jiraVersion': { type: Boolean, optional: true },
    'settings.jiraVersions': { type: Boolean, optional: true },
    'settings.jiraSelect': { type: Boolean, optional: true },
    'settings.jiraMultiSelect': { type: Boolean, optional: true },
    'settings.jiraRadio': { type: Boolean, optional: true },
    'settings.jiraCheckboxes': { type: Boolean, optional: true },
    'settings.jiraLabels': { type: Boolean, optional: true },
    'settings.jiraSourceFieldName': { type: String, optional: true, max: 100 },
    'settings.jiraSingleLine': { type: Boolean, optional: true },
    'settings.jiraRichText': { type: Boolean, optional: true },
    'settings.jiraUrl': { type: Boolean, optional: true },
    'settings.jiraDateTime': { type: Boolean, optional: true },
    'settings.jiraTimeField': {
      type: String, optional: true, allowedValues: ['original', 'remaining'],
    },
    'settings.jiraEstimateFieldId': { type: String, optional: true, regEx: /^customfield_\d{1,20}$/ },
    'settings.jiraEstimateUnit': { type: String, optional: true, max: 80 },
    'settings.openProjectChoiceBinding': { type: String, optional: true, regEx: /^[a-f0-9]{64}$/ },
    'settings.openProjectEmptyChoiceResource': {
      type: String, optional: true, allowedValues: ['principals', 'versions', 'custom_field_items', 'custom_options'],
    },
    'settings.openProjectCommentKey': { type: String, optional: true, regEx: /^custom(?:Field|Comment)[1-9]\d{0,15}$/ },
    'settings.openProjectPairName': { type: String, optional: true, max: 100 },
    'settings.openProjectDateOnly': { type: Boolean, optional: true },
    'settings.openProjectDerivedDate': { type: Boolean, optional: true },
    'settings.openProjectScalarType': { type: String, optional: true, allowedValues: ['Integer', 'Float', 'Boolean', 'String', 'DateTime'] },
    'settings.openProjectLink': { type: Boolean, optional: true },
    'settings.openProjectFormattable': { type: Boolean, optional: true },
    'settings.currencyCode': {
      type: String,
      optional: true,
    },
    'settings.dropdownItems': {
      /**
       * list of drop down items objects
       */
      type: Array,
      optional: true,
    },
    'settings.dropdownItems.$': {
      type: new SimpleSchema({
        _id: {
          /**
           * ID of the drop down item
           */
          type: String,
        },
        openProjectParentHref: { type: String, optional: true, regEx: /^\/api\/v3\/custom_field_items\/[1-9]\d{0,15}$/ },
        openProjectLabel: { type: String, optional: true, max: 500 },
        openProjectShort: { type: String, optional: true, max: 500 },
        openProjectUnweighted: { type: Boolean, optional: true },
        openProjectWeight: { type: String, optional: true, regEx: OPENPROJECT_WEIGHT_PATTERN },
        openProjectHref: { type: String, optional: true, regEx: /^\/api\/v3\/(?:users|groups|placeholder_users|versions|custom_options|custom_field_items)\/[1-9]\d{0,15}$/ },
        name: {
          /**
           * name of the drop down item
           */
          type: String,
        },
      }),
    },
    'settings.stringtemplateFormat': {
      type: String,
      optional: true,
    },
    'settings.stringtemplateSeparator': {
      type: String,
      optional: true,
    },
    showOnCard: {
      /**
       * should we show on the cards this custom field
       */
      type: Boolean,
      defaultValue: false,
    },
    automaticallyOnCard: {
      /**
       * should the custom fields automatically be added on cards?
       */
      type: Boolean,
      defaultValue: false,
    },
    alwaysOnCard: {
      /**
       * should the custom field be automatically added to all cards?
       */
      type: Boolean,
      defaultValue: false,
    },
    showLabelOnMiniCard: {
      /**
       * should the label of the custom field be shown on minicards?
       */
      type: Boolean,
      defaultValue: false,
    },
    cardKinds: {
      /**
       * #2012: the card kinds this field belongs to ('story', 'task'); empty
       * is every card (models/lib/cardKinds.js).
       */
      type: Array,
      optional: true,
    },
    'cardKinds.$': {
      type: String,
      allowedValues: ['story', 'task'],
    },
    showSumAtTopOfList: {
      /**
       * should the sum of the custom fields be shown at top of list?
       */
      type: Boolean,
      defaultValue: false,
    },
    readOnly: {
      /**
       * #3143: when true, every board member SEES this custom field's value,
       * but only a board admin can set or change it - a "display-only" field
       * for a score or a computed value. Set through the REST API, a rule or
       * by an admin. Enforced on the server with adminOnly's write guard
       * (models/lib/adminOnlyCustomFields.js mayWriteField). Defaults to false.
       */
      type: Boolean,
      defaultValue: false,
    },
    adminOnly: {
      /**
       * #3141: when true, this custom field's VALUE is hidden from - and
       * cannot be set by - a non board-admin board member: not on the card
       * detail view, not on the minicard, and not through the server-side
       * setCustomField method (a UI-only hide is not real access control).
       * Defaults to false so every existing custom field is unaffected.
       */
      type: Boolean,
      defaultValue: false,
    },
    sort: {
      /**
       * #4165: the user-settable DISPLAY order of the custom field, both in the
       * board-settings list and on a card. Ascending, lower first - mirrors
       * Lists' own `sort` field. A newly created field defaults to the end of
       * the board's current list (the client passes `existingCount` on insert)
       * rather than jumping to the top; fields created before this existed have
       * no `sort` of their own and fall back to name order (see
       * models/lib/customFieldsWD.js).
       */
      type: Number,
      optional: true,
    },
    createdAt: {
      type: Date,
      optional: true,
      autoValue: createdAtAutoValue,
    },
    modifiedAt: {
      type: Date,
      autoValue: modifiedAtAutoValue,
    },
  }),
);

CustomFields.addToAllCards = async cf => {
  await Cards.updateAsync(
    {
      boardId: { $in: cf.boardIds },
      customFields: { $not: { $elemMatch: { _id: cf._id } } },
    },
    {
      $push: { customFields: { _id: cf._id, value: null } },
    },
    { multi: true },
  );
};

CustomFields.helpers({
  async addBoard(boardId) {
    if (boardId) {
      return await CustomFields.updateAsync(this._id, {
        $push: { boardIds: boardId },
      });
    }
    return null;
  },
});

export default CustomFields;
