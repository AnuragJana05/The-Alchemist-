# The Alchemist - Algorithm Plan

## 1. Objective
Create an interactive game where players combine
elements to discover new elements.

## 2. Initial Elements
- Fire
- Water
- Earth
- Air

## 3. Crafting Algorithm
1. Start the game.
2. Display the initial elements.
3. Allow the player to select two elements.
4. Check their combination in the recipe data.
5. If a matching recipe exists:
   - Find the resulting element.
   - Check whether it is already discovered.
   - If not, add it to the inventory.
6. Otherwise, display a no-reaction message.
7. Save the discovered elements.
8. Repeat the process.

## 4. Example Recipes
- Fire + Water = Steam
- Earth + Water = Mud
- Fire + Earth = Lava

## 5. Special Conditions
- The order of ingredients should not matter.
- Duplicate elements should not be added.
- Invalid combinations should be handled.

## 6. Data Storage
- JSON for elements and recipes.
- LocalStorage for player progress.