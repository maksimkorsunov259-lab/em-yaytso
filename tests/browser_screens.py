"""Regression checks for the route card, plan, clinical notes and report."""
import os
from playwright.sync_api import sync_playwright, expect

url = os.getenv("APP_URL", "http://127.0.0.1:8028/em-yaytso/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH", "/usr/bin/chromium"))
    page = browser.new_page(viewport={"width": 375, "height": 812})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_function("!loading && !pendingWrites && !!state")
    screen = page.locator("#screen")

    # Exercise renderers with a synthetic in-memory profile, without saving a diary.
    def show(view):
        page.evaluate("(view) => render(view)", view)

    for view in ("guide", "rules", "more", "plan", "report", "about"):
        show(view)
        if view == "guide":
            expect(screen.locator("#em-read-guide")).to_have_count(1)
            expect(screen.locator(".evidence")).to_have_count(1)
        elif view == "rules":
            expect(screen).to_contain_text("Замена рецепта на той же ступени")
            expect(screen).to_contain_text("Непосредственное и отсроченное окна")
        elif view == "more":
            expect(screen.locator("#sources")).to_contain_text("Выбранная основа")
            expect(screen.locator("#who-for")).to_contain_text("FPIES")
        elif view == "plan":
            expect(screen.locator("#standard-recipe-fields #approved-recipe-fields")).to_have_count(1)
        elif view == "report":
            expect(screen).to_contain_text("Клинический маршрут и наблюдение")
            expect(screen).to_contain_text("Результат по каждому рецепту")
            expect(screen).to_contain_text("Клиническая оценка после реакции")
        else:
            assert page.evaluate("screens.about().includes(evidence())")

    page.evaluate("""() => {
        state.assigned = true;
        state.restricted = false;
        state.plan.stage = recipes[0].step;
        state.plan.recipeId = '';
        state.plan.allowedRecipes = [{recipeId: recipes[0].id, start: 'Тест', schedule: 'Тест'}];
    }""")
    show("today")
    card = screen.locator("#current-step-card")
    expect(card.locator("[data-go=chooseRecipe]")).to_have_count(1)
    expect(card.locator("[data-action=new-entry]")).to_have_count(0)

    # Dollar signs in patient text must not become replacement patterns or HTML.
    text = "Тест $& $$ <em>план</em>"
    page.evaluate("""value => {
        state.plan.recipeId = recipes[0].id;
        state.plan.goal = value;
        state.paused = true;
    }""", text)
    show("today")
    expect(card).to_have_count(1)
    expect(card).to_contain_text(text)
    expect(card.locator("[data-go=clinicalReview]")).to_have_count(1)
    page.evaluate("""value => {
        state.restricted = true;
        state.plan.phenotype = 'fpies';
        state.plan.specialistPlan = value;
        state.paused = false;
    }""", text)
    show("today")
    expect(card).to_have_count(1)
    expect(card).to_contain_text(text)
    expect(card.locator("[data-action=new-observation]")).to_have_count(1)
    expect(card.locator("[data-action=new-entry]")).to_have_count(0)
    expect(screen.locator("#daily-card")).to_have_count(1)
    assert not errors, errors
    browser.close()
