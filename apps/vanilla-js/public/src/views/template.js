// @ts-check

export function cloneTemplate(id) {
  const template = document.getElementById(id);
  if (!(template instanceof HTMLTemplateElement)) throw new Error(`Missing <template id="${id}">`);
  const root = template.content.firstElementChild?.cloneNode(true);
  if (!(root instanceof HTMLElement)) throw new Error(`<template id="${id}"> has no root element`);
  return root;
}

export function part(root, selector) {
  const element = root.querySelector(selector);
  if (element === null) throw new Error(`Missing ${selector} in template`);
  return (element);
}
