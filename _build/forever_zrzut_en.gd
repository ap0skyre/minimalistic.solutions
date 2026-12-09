extends "res://tests/zrzut.gd"
## Zrzuty z gry po angielsku do strony (nie rusza repo gry): tłumaczenie tylko na czas zrzutu.
##   Godot --path <gra> --script <ten plik> -- <scena> <plik.png>
## Klucze bez angielskiego zostają po polsku (widać je wtedy na zrzucie).

const EN := {
	"AKCJA_MIAU": "MEOW", "AKCJA_MOW": "TALK", "AKCJA_WYJDZ": "EXIT", "AKCJA_GLASKAJ": "PET",
	"ODZNAKA": "BADGE · %s", "NOC": "NIGHT",
	"MRUCZENIE": "PURRING", "GOTOWE": "DONE", "GLASKANIE": "PETTING",
	"GLASKAJ_PODPOWIEDZ": "BEHIND THE EARS, ON THE CHEEKS, UNDER THE CHIN",
}
var MISJE := {
	&"m1_0": {"numer": "CHAPTER 1", "tytul": "Night", "cel": "Get out of the rain"},
	&"m1_5": {"tytul": "Rooftops", "cel": "Climb the water tower", "cele_krokow": PackedStringArray(["Climb the water tower", "Look"])},
}
const ODZNAKI := {"dachowiec": "Rooftopper"}


func _initialize() -> void:
	var t := Translation.new()
	t.locale = "en"
	var f := FileAccess.open("res://translations/strings.csv", FileAccess.READ)
	f.get_csv_line()
	while not f.eof_reached():
		var w := f.get_csv_line()
		if w.size() >= 2 and not w[0].is_empty():
			t.add_message(w[0], EN.get(w[0], w[1]))
	TranslationServer.add_translation(t)
	super()


func _run() -> void:
	TranslationServer.set_locale("en")  # GameState._ready ustawia pl, więc dopiero tutaj
	var misje: Node = root.get_node("/root/Misje")
	var lista: Dictionary = misje.get("_misje")
	for id: StringName in MISJE:
		var m: Resource = lista[id]
		for pole: String in MISJE[id]:
			m.set(pole, MISJE[id][pole])
	for o: Dictionary in misje.get("odznaki"):
		if ODZNAKI.has(o["id"]):
			o["nazwa"] = ODZNAKI[o["id"]]
	await super()
