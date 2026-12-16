function buildGaragePicker() {
  const picker = document.getElementById('weaponPicker');
  picker.textContent = '';
  picker.style.gridTemplateColumns = `repeat(${GARAGE_SERVICES.length}, 44px)`;
  GARAGE_SERVICES.forEach((service, index) => {
    const price = `<span class="price">$${service.price}</span>`;
    appendPickerEntry(picker, GARAGE_ICONS[service.k] + price, false, () => pickWeapon(index));
  });
}
