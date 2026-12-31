<?php

declare(strict_types=1);

namespace Primavista\SuluBundle\Tests;

use PHPUnit\Framework\TestCase;
use Primavista\SuluBundle\Admin\PrimavistaAdmin;
use Primavista\SuluBundle\Content\TextEditorSanitizingDataMapper;
use Primavista\SuluBundle\HtmlSanitizer\TextEditorSanitizers;
use Sulu\Bundle\AdminBundle\Metadata\MetadataProviderRegistry;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\ServiceLocator;
use Primavista\SuluBundle\PrimavistaSuluBundle;

final class BundleTest extends TestCase
{
    public function testPathPointsAtTheBundleRoot(): void
    {
        $bundle = new PrimavistaSuluBundle();

        self::assertSame(\dirname(__DIR__), $bundle->getPath());
        self::assertFileExists($bundle->getPath().'/translations/admin.en.json');
        self::assertFileExists($bundle->getPath().'/assets/admin/index.js');
    }

    public function testTranslationsCoverTheSameKeysInEveryLanguage(): void
    {
        $english = $this->translations('en');
        $german = $this->translations('de');

        self::assertSame(\array_keys($english), \array_keys($german));
        self::assertContains('sulu_admin.primavista.toolbar.bold', \array_keys($english));
        self::assertContains('sulu_admin.text_editor', \array_keys($english));
        foreach ($english as $key => $value) {
            self::assertStringStartsWith('sulu_admin.', $key);
            self::assertNotSame('', \trim($value), $key);
        }
    }

    public function testRegistersTheSanitizingDataMapperWithSulusConfigs(): void
    {
        $container = $this->container(['sanitize' => true], [
            'mini' => ['enterMode' => 'br', 'tags' => ['strong'], 'attributes' => []],
        ]);

        $definition = $container->getDefinition('primavista_sulu.text_editor_sanitizing_data_mapper');
        self::assertSame([['priority' => TextEditorSanitizingDataMapper::PRIORITY]], $definition->getTag('sulu_content.data_mapper'));

        $sanitizers = $container->get('primavista_sulu.text_editor_sanitizers');
        self::assertInstanceOf(TextEditorSanitizers::class, $sanitizers);
        self::assertSame('<strong>a</strong>b', $sanitizers->get('mini')->sanitize('<strong>a</strong><em>b</em>'));
    }

    public function testAllowsConfiguredTags(): void
    {
        $container = $this->container(['sanitize' => true, 'tags' => ['hr']], null);

        $sanitizers = $container->get('primavista_sulu.text_editor_sanitizers');
        self::assertInstanceOf(TextEditorSanitizers::class, $sanitizers);
        self::assertSame('<p>a</p><hr />', $sanitizers->get(null)->sanitize('<p>a</p><hr>'));
    }

    public function testElementsReachTheSanitizerAndTheAdminConfig(): void
    {
        $container = $this->container(['sanitize' => true, 'elements' => [['tag' => 'mark', 'label' => 'Highlight'], ['tag' => 'abbr', 'attributes' => ['title']]]], null);

        $sanitizers = $container->get('primavista_sulu.text_editor_sanitizers');
        self::assertInstanceOf(TextEditorSanitizers::class, $sanitizers);
        self::assertSame('<p><mark>a</mark></p>', $sanitizers->get(null)->sanitize('<p><mark>a</mark></p>'));

        $admin = $container->get('primavista_sulu.admin');
        self::assertInstanceOf(PrimavistaAdmin::class, $admin);
        self::assertSame('primavista', $admin->getConfigKey());
        self::assertSame(
            ['elements' => [
                ['tag' => 'mark', 'class' => null, 'attributes' => [], 'label' => 'Highlight', 'kind' => 'inline'],
                ['tag' => 'abbr', 'class' => null, 'attributes' => ['title'], 'label' => 'abbr', 'kind' => 'inline'],
            ], 'tags' => []],
            $admin->getConfig(),
        );
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function invalidElements(): iterable
    {
        yield 'generic tag without class' => [['tag' => 'span'], 'set a class'];
        yield 'dangerous tag' => [['tag' => 'script'], 'cannot be allowed'];
        yield 'event handler' => [['tag' => 'mark', 'attributes' => ['onclick']], 'not allowed'];
        yield 'style' => [['tag' => 'mark', 'attributes' => ['style']], 'not allowed'];
        yield 'block kind on a paragraph' => [['tag' => 'p', 'class' => 'lead', 'kind' => 'block'], 'cannot wrap blocks'];
        yield 'unknown kind' => [['tag' => 'aside', 'kind' => 'wrapper'], 'is not allowed for path'];
        yield 'bad name' => [['tag' => 'Mark<'], 'not a valid element name'];
    }

    /**
     * @param array<string, mixed> $element
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidElements')]
    public function testRejectsUnsafeElements(array $element, string $message): void
    {
        $this->expectException(\Symfony\Component\Config\Definition\Exception\InvalidConfigurationException::class);
        $this->expectExceptionMessage($message);

        $this->container(['sanitize' => true, 'elements' => [$element]], null);
    }

    public function testAClassClaimsAGenericTagAndTwoElementsMayShareOne(): void
    {
        $container = $this->container(['sanitize' => true, 'elements' => [['tag' => 'span', 'class' => 'lead'], ['tag' => 'mark', 'class' => 'yellow'], ['tag' => 'mark', 'class' => 'green']]], null);

        $admin = $container->get('primavista_sulu.admin');
        self::assertInstanceOf(PrimavistaAdmin::class, $admin);
        self::assertCount(3, $admin->getConfig()['elements'] ?? []);
    }

    public function testBlockAndVoidElementsReachTheSanitizerAndTheAdmin(): void
    {
        $container = $this->container(['sanitize' => true, 'elements' => [
            ['tag' => 'aside', 'class' => 'note', 'kind' => 'block'],
            ['tag' => 'div', 'class' => 'newsletter', 'kind' => 'void'],
        ]], null);

        $html = '<aside class="note"><p>a</p></aside><div class="newsletter"></div>';
        $sanitizers = $container->get('primavista_sulu.text_editor_sanitizers');
        self::assertInstanceOf(TextEditorSanitizers::class, $sanitizers);
        self::assertSame($html, $sanitizers->get(null)->sanitize($html));

        $admin = $container->get('primavista_sulu.admin');
        self::assertInstanceOf(PrimavistaAdmin::class, $admin);
        self::assertSame(['block', 'void'], array_column($admin->getConfig()['elements'] ?? [], 'kind'));
    }

    public function testTheAdminAlsoGetsTheServerTags(): void
    {
        $container = $this->container(['sanitize' => true, 'tags' => ['blockquote', 'hr']], null);

        $admin = $container->get('primavista_sulu.admin');
        self::assertInstanceOf(PrimavistaAdmin::class, $admin);
        self::assertSame(['elements' => [], 'tags' => ['blockquote', 'hr']], $admin->getConfig());
    }

    public function testNoAdminConfigWithoutElements(): void
    {
        self::assertFalse($this->container(['sanitize' => true], null)->hasDefinition('primavista_sulu.admin'));
    }

    public function testSanitizingCanBeSwitchedOff(): void
    {
        $container = $this->container(['sanitize' => false], null);

        self::assertFalse($container->hasDefinition('primavista_sulu.text_editor_sanitizing_data_mapper'));
        self::assertTrue($container->hasDefinition('primavista_sulu.text_editor_sanitizers'));
    }

    /**
     * @param array<string, mixed>                     $config
     * @param array<string, array<string, mixed>>|null $textEditorConfigs `sulu_admin.text_editor_configs`, null on Sulu 3.0
     */
    private function container(array $config, ?array $textEditorConfigs): ContainerBuilder
    {
        $container = new ContainerBuilder();
        $container->setParameter('kernel.environment', 'test');
        $container->setParameter('kernel.build_dir', sys_get_temp_dir());
        if (null !== $textEditorConfigs) {
            $container->setParameter(PrimavistaSuluBundle::TEXT_EDITOR_CONFIGS_PARAMETER, $textEditorConfigs);
        }
        $container->register('sulu_admin.metadata_provider_registry', MetadataProviderRegistry::class)
            ->addArgument(new ServiceLocator([]));

        $bundle = new PrimavistaSuluBundle();
        $bundle->build($container);
        $extension = $bundle->getContainerExtension();
        self::assertNotNull($extension);
        $extension->load([$config], $container);

        foreach ($container->getDefinitions() as $definition) {
            $definition->setPublic(true);
        }
        $container->compile();

        return $container;
    }

    /**
     * @return array<string, string>
     */
    private function translations(string $locale): array
    {
        $content = \file_get_contents(\dirname(__DIR__).'/translations/admin.'.$locale.'.json');
        self::assertNotFalse($content);

        /** @var array<string, string> $decoded */
        $decoded = \json_decode($content, true, 512, \JSON_THROW_ON_ERROR);

        return $decoded;
    }
}
