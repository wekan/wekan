'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {jiraPortableFieldType,validJiraSourceFieldName}=require('../models/lib/jiraCustomFieldTypes.js');
const source=fs.readFileSync('client/components/sidebar/sidebarCustomFields.js','utf8');
const start=source.indexOf("  'click .primary'(evt, tpl) {");
// The save ends where it steps back from its own popup, closes its panel in
// Card Settings (2026-10-28), or empties the form (client/lib/popupBack.js).
const end=source.indexOf('\n    // Its own popup steps back.',start);
assert.ok(start>=0&&end>start);
const body=source.slice(source.indexOf('{',start)+1,end);
function save(type,marker,settings={},originalType=type){
 let update;
 const field={_id:'field',type:originalType,settings:{jiraTimeField:marker,...settings}};
 const handler=vm.runInNewContext(`(function(evt,tpl){${body}})`,{
  Template:{currentData:()=>field},ReactiveCache:{getCustomField:()=>field},
  jiraPortableFieldType,validJiraSourceFieldName,getSettings:()=>({}),CustomFields:{update:(id,modifier)=>{update=modifier.$set;}},
 });
 handler({preventDefault(){}},{type:{get:()=>type},find:selector=>selector==='.js-field-name'?{value:'Renamed'}:null});
 return update;
}
test('numeric custom-field saves retain valid Jira estimate markers',()=>{
 for(const marker of ['original','remaining']){
  const data=save('number',marker);
  assert.equal(data.name,'Renamed');assert.equal(data.settings.jiraTimeField,marker);
 }
});
test('non-numeric and invalid integration markers do not survive a field save',()=>{
 for(const [type,marker] of [['text','original'],['number','unknown'],['number',undefined]]){
  assert.equal(save(type,marker).settings.jiraTimeField,undefined);
 }
});
test('saving display settings retains matching Jira field types',()=>{
 for(const [type,kind] of [['dropdown','jiraCascade'],['dropdownMultiSelect','jiraLabels'],
   ['dropdown','jiraProject'],['dropdown','jiraVersion'],['dropdownMultiSelect','jiraVersions'],
   ['dropdown','jiraSelect'],['dropdown','jiraRadio'],
   ['dropdownMultiSelect','jiraMultiSelect'],['dropdownMultiSelect','jiraCheckboxes'],
   ['text','jiraUrl'],['text','jiraRichText'],['text','jiraSingleLine'],['date','jiraDateOnly'],['date','jiraDateTime']]){
  assert.equal(save(type,undefined,{[kind]:true}).settings[kind],true);
  assert.equal(save('number',undefined,{[kind]:true},type).settings[kind],undefined);
 }
});
test('saving field settings preserves the original Jira title for the same type',()=>{
 const settings={jiraSourceFieldName:'Details'};
 assert.equal(save('text',undefined,settings).settings.jiraSourceFieldName,'Details');
 assert.equal(save('number',undefined,settings,'text').settings.jiraSourceFieldName,undefined);
});
