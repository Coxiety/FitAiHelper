"""Tests hồi quy cho quy tắc dị ứng & đồ mặn đa ngữ, phủ định sữa thực vật / bơ hạt và tách đậu phộng vs hạt cây."""
from __future__ import annotations

import pytest

from services.health_rules import _is_salty_food, dietary_allergen_warnings


def _flagged(restriction: str, food: str) -> bool:
    return bool(dietary_allergen_warnings(restriction, [food]))


@pytest.mark.parametrize("food", [
    "Sữa đậu nành",
    "Almond Milk",
    "Coconut Milk",
    "Peanut Butter",
    "Almond Butter",
    "Bơ đậu phộng",
])
def test_plant_milk_and_nut_butter_do_not_trigger_dairy(food: str):
    assert not _flagged("Dị ứng sữa", food)


@pytest.mark.parametrize("food", ["Sữa chua Hy Lạp", "Fromage Blanc Nature", "Cheddar Cheese", "Greek Yogurt"])
def test_real_dairy_multilingual_matches(food: str):
    assert _flagged("Dị ứng sữa", food)


def test_peanut_vs_tree_nuts_separation():
    assert not _flagged("Dị ứng đậu phộng", "Almond Butter")
    assert not _flagged("Dị ứng đậu phộng", "Hazelnut Spread With Cocoa")
    assert _flagged("Dị ứng đậu phộng", "Creamy Peanut Butter")
    assert _flagged("Dị ứng hạt", "Almond Butter")
    assert _flagged("Dị ứng hạt", "Creamy Peanut Butter")


@pytest.mark.parametrize("food", ["Plain Sardines", "Albacore Tuna", "Filets de maquereau", "Thunfisch Filets"])
def test_multilingual_fish_matches(food: str):
    assert _flagged("Dị ứng cá", food)


def test_gluten_negations_and_hits():
    assert not _flagged("Dị ứng gluten", "Marinara Pasta Sauce")
    assert not _flagged("Dị ứng gluten", "Gluten Free Crackers")
    assert _flagged("Dị ứng gluten", "Sourdough Crackers")
    assert _flagged("Dị ứng gluten", "Croissant")


@pytest.mark.parametrize("food", [
    "Salted Pretzels",
    "Soy Sauce",
    "Smoked Salmon",
    "Bacon & Eggs",
    "Cheddar Cheese",
    "Buldak Spicy Ramen",
])
def test_english_salty_hints_match(food: str):
    assert _is_salty_food(food)


@pytest.mark.parametrize("food", [
    "Unsalted Peanuts",
    "Low Sodium Chicken Soup",
    "No Added Salt Tomatoes",
    "Cottage Cheese",
    "Cream Cheese",
])
def test_english_salty_negations_do_not_match(food: str):
    assert not _is_salty_food(food)
